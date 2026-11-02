import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import postgres from "postgres";

interface Feed {
    total: number;
    totalEntries: number;
    page: number;
    rows: { id: string; transfer_counterpart_id: string | null }[];
}

/** Run only against a disposable local database; schema and all fixtures roll back. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const sourceUrl = new URL(process.env.DATABASE_URL ?? "");
    if (!["localhost", "127.0.0.1"].includes(sourceUrl.hostname))
        throw new Error(
            "Feed integration requires a local database administrator",
        );
    const admin = postgres(sourceUrl.toString(), {
        max: 1,
        onnotice: () => {},
    });
    const databaseName = `transaction_feed_test_${randomUUID().replaceAll("-", "")}`;
    await admin.unsafe(`create database "${databaseName}"`);
    const targetUrl = new URL(sourceUrl);
    targetUrl.pathname = `/${databaseName}`;
    const db = postgres(targetUrl.toString(), { max: 1, onnotice: () => {} });
    const rollback = Symbol("rollback");
    try {
        await db.begin(async (sql) => {
            await sql.unsafe(`
                create schema stash;
                create table stash.user_redbark(id text primary key, "user" text);
                create table stash.redbark_account(id text, user_redbark_id text, "user" text, account_number text, deleted_at timestamptz, primary key(user_redbark_id,id));
                create table stash.merchant(id text primary key, identity jsonb);
                create table stash.redbark_transaction(id text, user_redbark_id text, account_id text, date text, description text, reference text, amount numeric, currency text, status text, merchant_id text, merchant_name text, category_id text, deleted_at timestamptz, primary key(user_redbark_id,account_id,id));
                create index on stash.redbark_transaction(user_redbark_id,account_id,date desc,id) where deleted_at is null;
                insert into stash.user_redbark values ('bank-a','owner'),('bank-b','owner'),('foreign-bank','other');
                insert into stash.redbark_account values ('spending','bank-a','owner','11111111',null),('savings','bank-b','owner','22222222',null),('foreign','foreign-bank','other','33333333',null),('inconsistent','bank-a','other','44444444',null);
            `);
            const bootstrap = await readFile(
                new URL("../drizzle/bootstrap/schema.sql", import.meta.url),
                "utf8",
            );
            const definition =
                /CREATE FUNCTION stash\.stash_transaction_feed\([\s\S]*?\n\$_\$;/.exec(
                    bootstrap,
                )?.[0];
            assert.ok(definition, "Bootstrap must define the transaction feed");
            await sql.unsafe(definition);
            await sql`revoke all on function stash.stash_transaction_feed(text,text[],text,text,jsonb,integer,integer) from public`;
            await sql`grant execute on function stash.stash_transaction_feed(text,text[],text,text,jsonb,integer,integer) to stash_app`;
            const add = async (
                id: string,
                amount: number,
                options: {
                    account?: string;
                    connection?: string;
                    date?: string | null;
                    description?: string;
                    reference?: string;
                    status?: string;
                    currency?: string;
                    deleted?: boolean;
                } = {},
            ) => {
                const account =
                    options.account ?? (amount > 0 ? "savings" : "spending");
                await sql`insert into stash.redbark_transaction(id,user_redbark_id,account_id,date,description,reference,amount,currency,status,deleted_at) values(${id},${options.connection ?? (account === "savings" ? "bank-b" : "bank-a")},${account},${options.date === undefined ? "2026-10-09" : options.date},${options.description ?? "Payment"},${options.reference ?? null},${amount},${options.currency ?? "AUD"},${options.status ?? "posted"},${options.deleted ? "2026-10-10" : null})`;
            };
            const feed = async (
                options: {
                    user?: string;
                    page?: number;
                    limit?: number;
                    accounts?: string[];
                    direction?: string;
                    search?: string;
                    selection?: {
                        id: string;
                        account_id: string;
                        user_redbark_id: string;
                    }[];
                } = {},
            ) => {
                const [result] = await sql<
                    { value: Feed }[]
                >`select stash.stash_transaction_feed(${options.user ?? "owner"},${options.accounts ?? []}::text[],${options.direction ?? "any"},${options.search ?? ""},${options.selection ? sql.json(options.selection) : null},${options.page ?? 1},${options.limit ?? 50}) as value`;

                return result.value;
            };
            const assertStablePage = async (
                options: Parameters<typeof feed>[0] = {},
            ) => {
                assert.deepEqual(
                    await feed(options),
                    await feed(options),
                    `Feed pagination must be stable for ${JSON.stringify(options)}`,
                );
            };
            const ids = (result: Feed) => result.rows.map((r) => r.id);
            await add("outgoing", -10000, {
                description: "TRANSFER 123456 TO SAVINGS",
                date: "2026-10-08",
            });
            await add("incoming", 10000, {
                description: "TRANSFER 123456 FROM SPENDING",
            });
            await add("new-posted", -500, { date: "2026-10-12" });
            await add("old-pending", -600, {
                date: "2026-09-01",
                status: "pending",
            });
            const first = await feed({ limit: 2 });
            assert.deepEqual(ids(first), ["old-pending", "new-posted"]);
            assert.equal(first.total, 4);
            assert.equal(first.totalEntries, 3);
            const second = await feed({ limit: 2, page: 2 });
            assert.deepEqual(ids(second), ["outgoing", "incoming"]);
            assert.equal(second.rows[0].transfer_counterpart_id, "incoming");
            assert.equal(second.rows[1].transfer_counterpart_id, "outgoing");
            assert.equal((await feed({ limit: 2, page: 999 })).page, 2);
            assert.deepEqual(ids(await feed({ accounts: ["savings"] })), [
                "incoming",
            ]);
            assert.equal(
                (await feed({ direction: "income" })).rows[0]
                    .transfer_counterpart_id,
                null,
            );
            assert.equal(
                (await feed({ search: "TO SAVINGS" })).rows[0]
                    .transfer_counterpart_id,
                null,
            );
            assert.deepEqual(
                ids(
                    await feed({
                        selection: [
                            {
                                id: "incoming",
                                user_redbark_id: "bank-b",
                                account_id: "savings",
                            },
                        ],
                    }),
                ),
                ["incoming"],
            );
            assert.equal((await feed({ selection: [] })).total, 0);
            const transferSelection = [
                {
                    id: "outgoing",
                    user_redbark_id: "bank-a",
                    account_id: "spending",
                },
                {
                    id: "incoming",
                    user_redbark_id: "bank-b",
                    account_id: "savings",
                },
            ];
            const selections: Parameters<typeof feed>[0][] = [
                {},
                { limit: 1 },
                { limit: 2, page: 2 },
                { limit: 2, page: 1000000 },
                { accounts: ["spending"] },
                { accounts: ["savings"] },
                { accounts: ["spending", "savings"] },
                { accounts: ["foreign", "unknown"] },
                { direction: "income" },
                { direction: "expense" },
                { search: "transfer" },
                { search: "TO SAVINGS" },
                { search: "not present" },
                { selection: [] },
                { selection: transferSelection },
                { selection: [transferSelection[0]] },
                { selection: [...transferSelection, transferSelection[0]] },
                {
                    selection: [
                        { ...transferSelection[0], account_id: "foreign" },
                    ],
                },
                { user: "unknown" },
                { user: "other" },
                { limit: 200 },
            ];
            for (const selection of selections)
                await assertStablePage(selection);

            // Ambiguity is checked before filters; excluding a duplicate cannot create a pair.
            await add("duplicate", 10000, {
                description: "TRANSFER 123456 duplicate",
                date: "2026-10-10",
            });
            assert.equal((await feed()).totalEntries, 5);
            const selected = await feed({
                selection: [
                    {
                        id: "outgoing",
                        user_redbark_id: "bank-a",
                        account_id: "spending",
                    },
                    {
                        id: "incoming",
                        user_redbark_id: "bank-b",
                        account_id: "savings",
                    },
                ],
            });
            assert.ok(
                selected.rows.every((r) => r.transfer_counterpart_id === null),
            );
            await assertStablePage({ selection: transferSelection });
            await sql`delete from stash.redbark_transaction where id='duplicate'`;
            await add("duplicate-out", -10000, {
                description: "TRANSFER 123456 duplicate",
            });
            assert.ok(
                (await feed()).rows
                    .filter((r) =>
                        ["outgoing", "incoming", "duplicate-out"].includes(
                            r.id,
                        ),
                    )
                    .every((r) => r.transfer_counterpart_id === null),
            );
            await assertStablePage({ selection: transferSelection });
            await sql`delete from stash.redbark_transaction where id='duplicate-out'`;

            await add("account-out", -12345, {
                description: "Transfer TO 2222-2222",
            });
            await add("account-in", 12345, {
                description: "Received payment",
                date: "2026-10-12",
            });
            assert.equal(
                (await feed()).rows.find((r) => r.id === "account-out")
                    ?.transfer_counterpart_id,
                "account-in",
            );
            await add("reference-out", -23456, { reference: "2612J1792579" });
            await add("reference-in", 23456, {
                reference: "2612J1792579280B00GD",
            });
            assert.equal(
                (await feed()).rows.find((r) => r.id === "reference-out")
                    ?.transfer_counterpart_id,
                "reference-in",
            );
            for (const [prefix, options] of [
                ["amount-only", {}],
                [
                    "currency",
                    { description: "TRANSFER 987654", currency: "USD" },
                ],
                [
                    "too-old",
                    { description: "TRANSFER 987654", date: "2026-10-13" },
                ],
                [
                    "pending",
                    { description: "TRANSFER 987654", status: "pending" },
                ],
                [
                    "bad-date",
                    { description: "TRANSFER 987654", date: "2026-02-30" },
                ],
                [
                    "bad-timezone",
                    {
                        description: "TRANSFER 987654",
                        date: "2026-10-09T12:00:00+99:00",
                    },
                ],
                ["null-date", { description: "TRANSFER 987654", date: null }],
                [
                    "unzoned-date",
                    {
                        description: "TRANSFER 987654",
                        date: "2026-10-09T12:00:00",
                    },
                ],
            ] as const) {
                await add(`${prefix}-out`, -50000, {
                    description: "TRANSFER 987654",
                });
                await add(`${prefix}-in`, 50000, options);
                const pairRows = (await feed()).rows.filter((r) =>
                    r.id.startsWith(prefix),
                );
                assert.equal(pairRows.length, 2);
                assert.ok(pairRows.every((r) => !r.transfer_counterpart_id));
                await sql`delete from stash.redbark_transaction where id in (${`${prefix}-out`},${`${prefix}-in`})`;
            }
            await add("foreign", 10000, {
                account: "foreign",
                connection: "foreign-bank",
                description: "TRANSFER 123456",
            });
            await add("inconsistent-owner", 10000, {
                account: "inconsistent",
                description: "TRANSFER 123456",
            });
            await add("deleted", 10000, {
                deleted: true,
                description: "TRANSFER 123456",
            });
            const safe = await feed();
            assert.ok(
                !ids(safe).includes("foreign") &&
                    !ids(safe).includes("inconsistent-owner") &&
                    !ids(safe).includes("deleted"),
            );
            assert.equal(
                safe.rows.find((r) => r.id === "outgoing")
                    ?.transfer_counterpart_id,
                "incoming",
            );
            assert.equal((await feed({ user: "unknown" })).total, 0);
            await add("zoned-out", -45678, {
                description: "TRANSFER 111222",
                date: "2026-10-08T23:00:00Z",
            });
            await add("zoned-in", 45678, {
                description: "TRANSFER 111222",
                date: "2026-10-12T07:00:00+08:00",
            });
            assert.equal(
                (await feed()).rows.find((r) => r.id === "zoned-out")
                    ?.transfer_counterpart_id,
                "zoned-in",
            );
            await add("from-account-out", -32123, {
                description: "Payment",
            });
            await add("from-account-in", 32123, {
                description: "transfer FROM 1111 1111",
            });
            assert.equal(
                (await feed()).rows.find((r) => r.id === "from-account-out")
                    ?.transfer_counterpart_id,
                "from-account-in",
            );
            await sql`insert into stash.merchant values ('merchant-test','{"brand":"Special brand"}')`;
            await sql`update stash.redbark_transaction set merchant_id='merchant-test' where id='new-posted'`;
            selections.push(
                { search: "special brand" },
                { search: "2612j1792579" },
                { search: "FROM" },
            );
            for (const selection of selections)
                await assertStablePage(selection);
            const [publicGrant] =
                await sql`select exists(select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid='stash.stash_transaction_feed(text,text[],text,text,jsonb,integer,integer)'::regprocedure and a.grantee=0 and a.privilege_type='EXECUTE') as allowed`;
            assert.equal(publicGrant.allowed, false);
            assert.equal(
                (
                    await sql<
                        { allowed: boolean }[]
                    >`select has_function_privilege('stash_app','stash.stash_transaction_feed(text,text[],text,text,jsonb,integer,integer)','EXECUTE') as allowed`
                )[0].allowed,
                true,
            );
            const [security] =
                await sql`select prosecdef,proconfig from pg_proc where proname='stash_transaction_feed'`;
            assert.equal(security.prosecdef, false);
            assert.ok(security.proconfig.includes('search_path=""'));
            await sql`insert into stash.redbark_transaction(id,user_redbark_id,account_id,date,description,amount,currency,status) select 'bulk-'||n,'bank-a','spending','2026-09-01','Ordinary card purchase',-1000,'AUD','posted' from generate_series(1,5400) n`;
            await sql`analyze stash.redbark_transaction`;
            await sql`analyze stash.redbark_account`;
            await sql`analyze stash.user_redbark`;
            const started = performance.now();
            const measured = await feed();
            const elapsed = performance.now() - started;
            assert.ok(measured.total > 5400);
            assert.ok(
                elapsed < 2000,
                `5,400-row page took ${Math.round(elapsed)}ms`,
            );
            for (const page of [1, 2, 109, 1000000])
                await assertStablePage({ page, limit: 50 });
            await assertStablePage({ page: 2, limit: 200 });
            const plan =
                await sql`explain (analyze,buffers,format json) select stash.stash_transaction_feed('owner','{}','any','',null,1,50)`;
            console.log(
                JSON.stringify({
                    checks: "transaction feed integration passed",
                    rows: measured.total,
                    elapsedMs: Math.round(elapsed),
                    plan,
                }),
            );
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
        await admin.unsafe(`drop database "${databaseName}"`);
        await admin.end();
    }
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
