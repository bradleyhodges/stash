import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { readPayeesInTransaction } from "../payees/read";
import { resolvePayeesInTransaction } from "../payees/resolve";
import { writePayeeInTransaction } from "../payees/write";
import { createPublicId, fromPublicId } from "../records/identifiers";
import { inTransaction, transactionClient } from "../transaction";

/** Schema rehearsal and fixtures are rolled back together; no migration history is written. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback");
    let checked = false;
    try {
        await inTransaction(async (sql) => {
            const user = randomUUID(),
                other = randomUUID();
            for (const owner of [user, other])
                await sql`insert into public."User"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
            const bill = fromPublicId("budget", createPublicId("budget"));
            const second = fromPublicId("budget", createPublicId("budget"));
            const third = fromPublicId("budget", createPublicId("budget"));
            await sql`insert into public.budget_assignment("user",source_key,category,merchant) values(${user},${`budget:${bill}`},'Bills','  Acme   Water  ')`;
            const [schema] = await sql<
                { exists: boolean }[]
            >`select to_regclass('public.payee') is not null as exists`;
            if (!schema.exists) {
                const migration = readFileSync(
                    new URL(
                        "../../setup/supabase/migrations/20261013142044_user_payees.sql",
                        import.meta.url,
                    ),
                    "utf8",
                );
                await sql.unsafe(migration);
                const [backfill] = await sql<
                    { merchant: string; name: string }[]
                >`select a.merchant,p.name from public.budget_assignment a join public.payee p on p.id=a.payee_id where a."user"=${user} and a.source_key=${`budget:${bill}`}`;
                assert.equal(backfill.name, "Acme Water");
                assert.equal(backfill.merchant, "Acme Water");
            }
            const run = (
                input: Parameters<typeof writePayeeInTransaction>[2],
            ) => writePayeeInTransaction(sql, user, input);
            const first = await run({ action: "create", name: "Acme Water" });
            const duplicate = await run({
                action: "create",
                name: "  ACME \t Water ",
            });
            assert.equal(first.id, duplicate.id);
            const foreign = await writePayeeInTransaction(sql, other, {
                action: "create",
                name: "Acme Water",
            });
            assert.notEqual(first.id, foreign.id);
            const resolve = (
                sourceKey: string,
                merchant: string,
                payeeId?: string | null,
            ) =>
                resolvePayeesInTransaction(sql, user, [
                    { sourceKey, merchant, payeeId },
                ]);
            for (const whitespace of ["\u2003", "\u00a0"]) {
                const pasted = `${whitespace}Acme${whitespace}Water${whitespace}`;
                assert.equal(
                    (await run({ action: "create", name: pasted })).id,
                    first.id,
                );
                assert.equal(
                    (await resolve(`budget:${second}`, pasted)).get(
                        `budget:${second}`,
                    )?.payeeId,
                    first.id,
                );
                const [legacy] = await sql<
                    { id: string }[]
                >`insert into public.payee("user",name) values(${user},${`Existing${whitespace}Provider`}) returning id`;
                const matches = await readPayeesInTransaction(sql, user, {
                    search: "Existing Provider",
                    status: "active",
                    page: 1,
                    limit: 10,
                });
                assert.equal(matches.payees[0]?.id, legacy.id);
                assert.equal(
                    (await run({ action: "create", name: "Existing Provider" }))
                        .id,
                    legacy.id,
                );
                assert.equal(
                    (
                        await resolve(
                            `budget:${second}`,
                            `Existing${whitespace}Provider`,
                        )
                    ).get(`budget:${second}`)?.payeeId,
                    legacy.id,
                );
                await assert.rejects(
                    () =>
                        run({ action: "rename", id: legacy.id, name: pasted }),
                    /already have/,
                );
                await run({ action: "delete", id: legacy.id });
                const created = await run({
                    action: "create",
                    name: `New${whitespace}Provider`,
                });
                assert.equal(
                    (
                        await run({
                            action: "create",
                            name: `New${whitespace}Provider`,
                        })
                    ).id,
                    created.id,
                );
                await run({ action: "delete", id: created.id });
            }
            const resolved = (
                await resolve(`budget:${bill}`, "acme water")
            ).get(`budget:${bill}`);
            assert.equal(resolved?.payeeId, first.id);
            assert.equal(resolved?.merchant, "Acme Water");
            await sql`update public.budget_assignment set payee_id=${first.id},merchant='Acme Water' where "user"=${user} and source_key=${`budget:${bill}`}`;
            await assert.rejects(
                () => resolve(`budget:${second}`, "Acme Water", foreign.id),
                /available payee/,
            );
            await assert.rejects(
                () =>
                    sql.savepoint(
                        (save) =>
                            save`update public.budget_assignment set payee_id=${foreign.id} where "user"=${user} and source_key=${`budget:${bill}`}`,
                    ),
                /budget_assignment_payee_owner/,
            );
            await assert.rejects(
                () =>
                    writePayeeInTransaction(sql, other, {
                        action: "rename",
                        id: first.id,
                        name: "Wrong owner",
                    }),
                /no longer available/,
            );
            const [before] = await sql<
                { revision: string }[]
            >`select revision from public.budget_editor_state where "user"=${user}`;
            await run({
                action: "rename",
                id: first.id,
                name: "Acme Utilities",
            });
            const [after] = await sql<
                { revision: string; merchant: string }[]
            >`select e.revision,a.merchant from public.budget_editor_state e join public.budget_assignment a on a."user"=e."user" where e."user"=${user} and a.source_key=${`budget:${bill}`}`;
            assert.equal(after.merchant, "Acme Utilities");
            assert.notEqual(after.revision, before.revision);
            await run({ action: "archive", id: first.id });
            const active = await readPayeesInTransaction(sql, user, {
                search: "",
                status: "active",
                page: 1,
                limit: 1,
            });
            assert.equal(active.pagination.total, 0);
            const archived = await readPayeesInTransaction(sql, user, {
                search: "utilities",
                status: "archived",
                page: 1,
                limit: 1,
            });
            assert.equal(archived.pagination.total, 1);
            assert.equal(archived.payees[0].id, first.id);
            assert.equal(archived.payees[0].budgetItemCount, 1);
            assert.equal(
                (
                    await resolve(
                        `budget:${bill}`,
                        "stale client name",
                        first.id,
                    )
                ).get(`budget:${bill}`)?.merchant,
                "Acme Utilities",
            );
            await assert.rejects(
                () => resolve(`budget:${second}`, "", first.id),
                /archived/,
            );
            await assert.rejects(
                () => run({ action: "create", name: "Acme Utilities" }),
                /archived/,
            );
            await assert.rejects(
                () => run({ action: "delete", id: first.id }),
                /used by budget items/,
            );
            await run({ action: "restore", id: first.id });
            assert.equal(
                (await resolve(`budget:${second}`, "", first.id)).get(
                    `budget:${second}`,
                )?.payeeId,
                first.id,
            );
            const newlyNamed = (
                await resolve(`budget:${third}`, "Local Grocer")
            ).get(`budget:${third}`);
            assert.ok(newlyNamed?.payeeId);
            const newlyNamedId = newlyNamed.payeeId;
            await assert.rejects(
                () =>
                    run({
                        action: "rename",
                        id: newlyNamedId,
                        name: "ACME UTILITIES",
                    }),
                /already have/,
            );
            assert.deepEqual(
                (await resolve(`budget:${third}`, "", null)).get(
                    `budget:${third}`,
                ),
                { payeeId: null, merchant: "" },
            );
            await run({ action: "delete", id: newlyNamed.payeeId });
            await run({ action: "delete", id: newlyNamed.payeeId });
            const destination = await run({
                action: "create",
                name: "Acme consolidated",
            });
            const merge = (targetId: string, expectedItemCount = 1) =>
                run({
                    action: "merge",
                    id: first.id,
                    targetId,
                    expectedItemCount,
                });
            await assert.rejects(() => merge(first.id), /different payee/);
            await assert.rejects(() => merge(foreign.id), /active payee/);
            await run({ action: "archive", id: destination.id });
            await assert.rejects(() => merge(destination.id), /active payee/);
            await run({ action: "restore", id: destination.id });
            await assert.rejects(
                () => merge(destination.id, 0),
                /linked budget items have changed/,
            );
            const unused = await readPayeesInTransaction(sql, user, {
                search: "",
                status: "unused",
                page: 1,
                limit: 10,
            });
            assert.deepEqual(
                unused.payees.map((item) => item.id),
                [destination.id],
            );
            const [revisionBeforeMerge] = await sql<{ revision: string }[]>`
                select revision from public.budget_editor_state where "user"=${user}`;
            assert.equal((await merge(destination.id)).id, destination.id);
            const [merged] = await sql<
                { payee_id: string; merchant: string; revision: string }[]
            >`
                select a.payee_id,a.merchant,e.revision from public.budget_assignment a
                join public.budget_editor_state e on e."user"=a."user"
                where a."user"=${user} and a.source_key=${`budget:${bill}`}`;
            assert.equal(merged.payee_id, destination.id);
            assert.equal(merged.merchant, "Acme consolidated");
            assert.notEqual(merged.revision, revisionBeforeMerge.revision);
            const [source] = await sql<{ archived: boolean }[]>`
                select archived_at is not null as archived from public.payee where "user"=${user} and id=${first.id}`;
            assert.equal(source.archived, true);
            await assert.rejects(
                () => merge(destination.id),
                /linked budget items have changed/,
            );
            await run({ action: "restore", id: first.id });
            const [retainedLink] = await sql<{ payee_id: string }[]>`
                select payee_id from public.budget_assignment where "user"=${user} and source_key=${`budget:${bill}`}`;
            assert.equal(retainedLink.payee_id, destination.id);
            const [security] = await sql<
                {
                    rls: boolean;
                    anon_select: boolean;
                    authenticated_select: boolean;
                    service_select: boolean;
                }[]
            >`
                select relrowsecurity as rls,has_table_privilege('anon','public.payee','select') as anon_select,
                    has_table_privilege('authenticated','public.payee','select') as authenticated_select,
                    has_table_privilege('service_role','public.payee','select') as service_select
                from pg_class where oid='public.payee'::regclass`;
            assert.deepEqual(security, {
                rls: true,
                anon_select: false,
                authenticated_select: false,
                service_select: true,
            });
            checked = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
    assert.ok(checked);
    console.log(
        "Payee integration passed: normalization, backfill, ownership, references, archive/restore, deletion and RLS. All changes rolled back.",
    );
}
void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
