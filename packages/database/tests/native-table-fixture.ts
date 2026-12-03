import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import type { DatabaseClient } from "../drizzle/client";
export type FixtureRow = Record<string, unknown>;
export interface NativeCall {
    table: string;
    sql: string;
    params: unknown[];
}
const clients: postgres.Sql[] = [];
/** Roll back every fixture, including failed assertions; all fixture writes target pg_temp. */
export async function closeNativeFixtures() {
    await Promise.all(
        clients.splice(0).map(async (client) => {
            try {
                await client`rollback`;
            } finally {
                await client.end({ timeout: 5 });
            }
        }),
    );
}
/** Materialize partial DTO fixtures as session-local PostgreSQL tables, executing real production SQL. */
export async function nativeTableFixture(
    input: Record<string, FixtureRow[]> = {},
    failureTable?: string,
) {
    const envFile = new URL("../.env", import.meta.url);
    const url =
        process.env.DATABASE_URL ??
        (existsSync(envFile)
            ? parseEnv(readFileSync(envFile, "utf8")).DATABASE_URL
            : undefined);
    if (
        !url ||
        !["localhost", "127.0.0.1", "[::1]", "::1"].includes(
            new URL(url).hostname,
        )
    )
        throw new Error(
            "Native table tests require a local PostgreSQL database",
        );
    const client = postgres(url, {
        max: 1,
        ssl: false,
        prepare: false,
        connection: { statement_timeout: 15000 },
    });
    clients.push(client);
    await client`begin isolation level repeatable read`;
    const tables: Record<string, FixtureRow[]> = structuredClone({
        instance_config: [{ singleton: true, currency: "AUD" }],
        ...input,
    });
    const add = (name: string, row: FixtureRow, keys: string[] = ["id"]) => {
        tables[name] ??= [];
        const rows = tables[name];
        const existing = rows.find((existing) =>
            keys.every((key) => existing[key] === row[key]),
        );
        if (existing)
            Object.assign(
                existing,
                Object.fromEntries(
                    Object.entries(row).filter(
                        ([, value]) => value !== undefined,
                    ),
                ),
            );
        else rows.push(row);
    };
    let generated = 0;
    const connection = (row: FixtureRow) => {
        const nested = row.user_redbark as FixtureRow | undefined;
        if (!nested) return;
        let id =
            row.user_redbark_id ??
            `fixture-connection-${nested.user ?? "owner"}`;
        const existing = tables.user_redbark?.find((r) => r.id === id);
        if (existing && existing.user !== nested.user)
            id = `${id}-owner-${nested.user}`;
        row.user_redbark_id = id;
        add("user_redbark", { id, ...nested });
    };
    for (const row of tables.redbark_transaction ?? []) {
        connection(row);
        const account = row.redbark_account as FixtureRow | undefined;
        if (account) {
            const existing = tables.redbark_account?.find(
                (a) =>
                    a.id === row.account_id &&
                    a.user_redbark_id === row.user_redbark_id,
            );
            if (
                existing &&
                ["user", "is_livemode", "deleted_at"].some(
                    (key) =>
                        key in account &&
                        key in existing &&
                        account[key] !== existing[key],
                )
            )
                row.account_id = `${row.account_id}-fixture-${generated++}`;
            add(
                "redbark_account",
                {
                    id: row.account_id,
                    user_redbark_id: row.user_redbark_id,
                    ...account,
                },
                ["id", "user_redbark_id"],
            );
        }
        const category = row.redbark_category as FixtureRow | undefined;
        if (category) {
            row.category_id ??= `fixture-category-${generated++}`;
            add(
                "redbark_category",
                {
                    id: row.category_id,
                    user_redbark_id: row.user_redbark_id,
                    ...category,
                },
                ["id", "user_redbark_id"],
            );
        }
        const merchant = row.merchant as FixtureRow | undefined;
        if (merchant) {
            row.merchant_id ??= `fixture-merchant-${generated++}`;
            add("merchant", { id: row.merchant_id, ...merchant });
        }
    }
    for (const row of tables.redbark_account ?? []) {
        connection(row);
        for (const name of ["redbark_balance", "redbark_account_details"]) {
            const value = row[name] as FixtureRow | undefined;
            if (!value) continue;
            const normalized = { ...value };
            if (name === "redbark_account_details" && !normalized.payload)
                normalized.payload = {
                    loan_details: value.loan_details,
                    lending_rate: value.lending_rate,
                    lending_rates: value.lending_rates,
                };
            add(
                name,
                {
                    id: `fixture-row-${generated++}`,
                    account_id: row.id,
                    user_redbark_id: row.user_redbark_id,
                    ...normalized,
                },
                ["account_id", "user_redbark_id"],
            );
        }
    }
    for (const row of tables.redbark_category ?? []) connection(row);
    for (const row of tables.rental_income ?? []) {
        const property = row.property as FixtureRow | undefined;
        if (property) {
            row.property_id ??=
                property.id ?? `fixture-property-${generated++}`;
            add("property", { id: row.property_id, ...property });
        }
    }
    for (const row of tables.stripe_transaction ?? []) {
        const owner = row.stripe_connection as FixtureRow | undefined;
        if (owner) {
            const existing = tables.stripe_connection?.find(
                (c) => c.id === row.connection_id,
            );
            if (
                existing &&
                ["user", "livemode"].some(
                    (key) =>
                        key in owner &&
                        key in existing &&
                        owner[key] !== existing[key],
                )
            )
                row.connection_id = `${row.connection_id}-fixture-${generated++}`;
            add("stripe_connection", { id: row.connection_id, ...owner });
        }
    }
    const names = await client<
        { tablename: string }[]
    >`select tablename from pg_tables where schemaname='stash'`;
    for (const { tablename } of names) {
        const name = `"${tablename.replaceAll('"', '""')}"`;
        await client.unsafe(
            `create temp table ${name} as select * from stash.${name} with no data`,
        );
        const rows = tables[tablename];
        if (rows?.length)
            await client.unsafe(
                `insert into pg_temp.${name} select * from jsonb_populate_recordset(null::pg_temp.${name},$1::text::jsonb)`,
                [JSON.stringify(rows)],
            );
    }
    const calls: NativeCall[] = [];
    const unsafe = (statement: string, params: unknown[] = []) => {
        const table = /from (?:"stash"|stash)\.(?:"([^"]+)"|([a-z_]+))/.exec(
            statement,
        );
        calls.push({
            table: table?.[1] ?? table?.[2] ?? "unknown",
            sql: statement,
            params,
        });
        if ((table?.[1] ?? table?.[2]) === failureTable)
            return Object.assign(Promise.reject(new Error("database_XX000")), {
                cancel: () => {},
            });

        return client.unsafe(
            statement.replace(/(?:"stash"|stash)\./g, "pg_temp."),
            params as never[],
        );
    };
    const fixtureClient = Object.assign(
        (...args: unknown[]) => Reflect.apply(client, client, args),
        client,
        { unsafe },
    ) as typeof client;
    // The fixture already owns its snapshot and temp tables on this connection.
    const begin = (
        options: string,
        work: (transaction: Pick<typeof client, "unsafe">) => Promise<unknown>,
    ): Promise<unknown> => {
        if (options !== "isolation level repeatable read read only")
            throw new Error(
                "Native table fixtures only support read snapshots",
            );

        return work(fixtureClient);
    };
    const db = drizzle({
        client: Object.assign(fixtureClient, { begin }),
    }) as DatabaseClient;

    return { db, calls };
}
