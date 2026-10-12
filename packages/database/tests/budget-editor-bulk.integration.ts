/** All bulk-edit fixtures and mutations roll back; no user records are changed. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "../budget/schemas";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { createPublicId, fromPublicId } from "../records/identifiers";
import { inTransaction, transactionClient } from "../transaction";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback");
    let checked = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const user = randomUUID(),
                    other = randomUUID();
                const income = fromPublicId("budget", createPublicId("budget")),
                    bill = fromPublicId("budget", createPublicId("budget")),
                    retained = fromPublicId("budget", createPublicId("budget")),
                    foreign = fromPublicId("budget", createPublicId("budget"));
                for (const owner of [user, other])
                    await sql`insert into public."User"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                for (const id of [income, bill, retained, foreign])
                    await sql`insert into public.budget(id,"user",name,direction,amount,currency,frequency,next_due) values(${id},${id === foreign ? other : user},'Bulk fixture',${id === income ? "income" : "expense"},100,'AUD','month','2026-10-01')`;
                await sql`insert into public.budget_assignment("user",source_key,category,merchant,funding_source_key) values(${user},${`budget:${bill}`},'Bills','',${`budget:${income}`}),(${user},${`budget:${retained}`},'Bills','',${`budget:${income}`})`;
                const revision = async () => {
                    const [row] = await sql<
                        { revision: string }[]
                    >`select revision from public.budget_editor_state where "user"=${user}`;
                    return row?.revision ?? "initial";
                };
                const initialRevision = await revision();
                const command = {
                    action: "items.save",
                    requestId: randomUUID(),
                    expectedRevision: initialRevision,
                    items: [],
                    categoryOrder: ["Bills"],
                    itemOrder: [],
                    deletedBudgetIds: [income, bill],
                };
                const run = (input: object) =>
                    writeBudgetPlanInTransaction(
                        sql,
                        user,
                        budgetPlanCommandSchema.parse(input),
                    );
                for (const deletedBudgetIds of [
                    [bill, foreign],
                    [fromPublicId("budget", createPublicId("budget"))],
                ])
                    await assert.rejects(
                        () =>
                            sql.savepoint(async (save) =>
                                writeBudgetPlanInTransaction(
                                    save,
                                    user,
                                    budgetPlanCommandSchema.parse({
                                        ...command,
                                        requestId: randomUUID(),
                                        deletedBudgetIds,
                                    }),
                                ),
                            ),
                        /no longer available/,
                    );
                await assert.rejects(
                    () =>
                        sql.savepoint(async (save) =>
                            writeBudgetPlanInTransaction(
                                save,
                                user,
                                budgetPlanCommandSchema.parse({
                                    ...command,
                                    requestId: randomUUID(),
                                    deletedBudgetIds: [income],
                                    itemOrder: [`budget:${retained}`],
                                    items: [
                                        {
                                            sourceKey: `budget:${retained}`,
                                            category: "Bills",
                                            merchant: "",
                                            accountId: fromPublicId(
                                                "account",
                                                createPublicId("account"),
                                            ),
                                            fundingSourceKey: null,
                                            priority: "flexible",
                                        },
                                    ],
                                }),
                            ),
                        ),
                    /same currency/,
                );
                assert.equal(
                    await revision(),
                    initialRevision,
                    "failed batches roll back revision changes",
                );
                const stillActive =
                    await sql`select id from public.budget where id in ${sql([income, bill, retained, foreign])} and deleted_at is null`;
                assert.equal(
                    stillActive.length,
                    4,
                    "foreign or missing IDs roll back the entire batch",
                );
                await assert.rejects(
                    () => run({ ...command, expectedRevision: "stale" }),
                    /changed while/,
                );
                const result = await run(command);
                assert.deepEqual(
                    await run(command),
                    result,
                    "retries reuse the ledger after deletion",
                );
                const archived =
                    await sql`select id from public.budget where id in ${sql([income, bill])} and deleted_at is not null`;
                assert.equal(archived.length, 2);
                const active =
                    await sql`select id from public.budget where id in ${sql([retained, foreign])} and deleted_at is null`;
                assert.equal(
                    active.length,
                    2,
                    "omission never deletes another item or another owner's budget",
                );
                const routes = await sql<
                    { source_key: string; funding_source_key: string | null }[]
                >`select source_key,funding_source_key from public.budget_assignment where "user"=${user}`;
                assert.deepEqual(Array.from(routes), [
                    {
                        source_key: `budget:${retained}`,
                        funding_source_key: null,
                    },
                ]);
                assert.notEqual(await revision(), initialRevision);
                await assert.rejects(
                    () =>
                        sql.savepoint(async (save) =>
                            writeBudgetPlanInTransaction(
                                save,
                                user,
                                budgetPlanCommandSchema.parse({
                                    ...command,
                                    requestId: randomUUID(),
                                    expectedRevision: await revision(),
                                }),
                            ),
                        ),
                    /no longer available/,
                );
                checked = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.equal(checked, true);
        console.log(
            "Bulk budget deletion ownership, atomicity, stale revisions, funding cleanup and retry checks passed (rolled back)",
        );
    } finally {
        await db.end({ timeout: 2 });
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
