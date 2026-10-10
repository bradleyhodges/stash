import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { writeTransactionInTransaction } from "../transactions/write";

/** Exercise the migration and actual writer only against a disposable local database. */
async function main() {
    const url = process.env.CATEGORIES_TEST_DATABASE_URL;
    if (
        !url ||
        !["127.0.0.1", "localhost"].includes(new URL(url).hostname) ||
        new URL(url).pathname !== "/transaction_categories_test"
    )
        throw new Error(
            "CATEGORIES_TEST_DATABASE_URL must name local transaction_categories_test",
        );
    const db = postgres(url, { max: 1, onnotice: () => {} });
    const rollback = Symbol("rollback");
    const migration = (name: string) =>
        readFile(
            new URL(`../../setup/supabase/migrations/${name}`, import.meta.url),
            "utf8",
        );
    try {
        await db.begin(async (sql) => {
            await sql.unsafe(`
                create role anon; create role authenticated; create role service_role;
                create table public."User" (id text primary key);
                create table public.user_redbark(id text primary key, "user" text);
                create table public.redbark_account(id text, user_redbark_id text, "user" text, deleted_at timestamptz);
                create table public.redbark_transaction(id text, account_id text, user_redbark_id text, deleted_at timestamptz);
                create table public.wealth_budget(id text primary key);
            `);
            await sql.unsafe(
                await migration("20261009065000_transaction_automation.sql"),
            );
            await sql`insert into public."User" values ('owner'),('other')`;
            await sql`insert into public.user_redbark values ('connection','owner')`;
            await sql`insert into public.redbark_account values ('account','connection','owner',null)`;
            await sql`insert into public.redbark_transaction values ('payment','account','connection',null)`;
            await sql`insert into public.transaction_annotation("user",user_redbark_id,account_id,transaction_id,category) values ('owner','connection','account','payment','Legacy category')`;
            await sql.unsafe(
                await migration(
                    "20261010064322_shared_transaction_categories.sql",
                ),
            );
            // This isolated fixture tests categories; the current writer also persists rule conditions.
            await sql`alter table public.transaction_rule add column conditions jsonb`;
            const [count] =
                await sql`select count(*)::int as total, count(distinct group_name)::int as groups from public.transaction_category`;
            assert.deepEqual(count, { total: 24, groups: 10 });
            assert.equal(
                (
                    await sql`select category from public.transaction_annotation`
                )[0].category,
                "Legacy category",
            );
            await sql.savepoint(async (tx) => {
                await tx`set local role authenticated`;
                assert.equal(
                    (await tx`select id from public.transaction_category`)
                        .length,
                    24,
                );
                for (const role of ["anon", "authenticated"])
                    assert.equal(
                        (
                            await tx`select has_table_privilege(${role}, 'public.transaction_category', 'INSERT,UPDATE,DELETE') as allowed`
                        )[0].allowed,
                        false,
                    );
                await tx`reset role`;
            });
            const rule = {
                id: randomUUID(),
                name: "Utility payments",
                pattern: "Provider",
                category: "Utilities",
                direction: "expense" as const,
                isTransfer: false,
                enabled: true,
            };
            const annotation = {
                action: "annotate" as const,
                connectionId: "connection",
                accountId: "account",
                transactionId: "payment",
                category: "Utilities",
                note: "Reviewed",
                isTransfer: false,
            };
            for (const category of ["Custom category", "utilities", "Housing"])
                for (const command of [
                    { ...annotation, category },
                    {
                        action: "rule.save" as const,
                        rule: { ...rule, category },
                    },
                ])
                    await assert.rejects(
                        () =>
                            writeTransactionInTransaction(
                                sql,
                                "owner",
                                command,
                            ),
                        /Choose an available category/,
                    );
            await writeTransactionInTransaction(sql, "owner", annotation);
            await writeTransactionInTransaction(sql, "owner", {
                action: "rule.save",
                rule,
            });
            await assert.rejects(
                () => writeTransactionInTransaction(sql, "other", annotation),
                /Transaction is unavailable/,
            );
            await assert.rejects(
                () =>
                    writeTransactionInTransaction(sql, "other", {
                        action: "rule.save",
                        rule,
                    }),
                /Rule is unavailable/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(async (tx) => {
                        await tx`update public.transaction_annotation set category='Invented'`;
                    }),
                (error: unknown) =>
                    error instanceof postgres.PostgresError &&
                    error.code === "23503",
            );
            await sql`update public.transaction_category set active=false where name='Utilities'`;
            await assert.rejects(
                () => writeTransactionInTransaction(sql, "owner", annotation),
                /Choose an available category/,
            );
            await sql`update public.transaction_category set name='Utility bills',active=true where name='Utilities'`;
            assert.equal(
                (
                    await sql`select category from public.transaction_rule where id=${rule.id}`
                )[0].category,
                "Utility bills",
            );
            assert.equal(
                (
                    await sql`select category from public.transaction_annotation`
                )[0].category,
                "Utility bills",
            );
            console.log(
                "Verified 24 shared categories, read-only grants, legacy retention, catalogue validation, ownership, database constraints and rename cascades.",
            );
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
