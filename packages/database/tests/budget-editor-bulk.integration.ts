/** All bulk-edit fixtures and mutations roll back; no user records are changed. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { writeBudgetPlanInTransaction } from "../budget/write";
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
                    await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                for (const id of [income, bill, retained, foreign])
                    await sql`insert into stash.budget(id,"user",name,direction,amount,currency,frequency,next_due) values(${id},${id === foreign ? other : user},'Bulk fixture',${id === income ? "income" : "expense"},100,'AUD','month','2026-10-01')`;
                await sql`insert into stash.budget_assignment("user",source_key,category,merchant,funding_source_key) values(${user},${`budget:${bill}`},'Bills','',${`budget:${income}`}),(${user},${`budget:${retained}`},'Bills','',${`budget:${income}`})`;
                const revision = async () => {
                    const [row] = await sql<
                        { revision: string }[]
                    >`select revision from stash.budget_editor_state where "user"=${user}`;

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
                            sql.savepoint(async (save) => {
                                const report =
                                    await writeBudgetPlanInTransaction(
                                        save,
                                        user,
                                        budgetPlanCommandSchema.parse({
                                            ...command,
                                            requestId: randomUUID(),
                                            deletedBudgetIds,
                                        }),
                                    );
                                assert.ok("failures" in report);
                                if ("failures" in report) {
                                    assert.equal(report.failures.length, 1);
                                    assert.match(
                                        report.failures[0].error,
                                        /no longer available/,
                                    );
                                    assert.deepEqual(
                                        report.deletedBudgetIds,
                                        deletedBudgetIds.includes(bill)
                                            ? [bill]
                                            : [],
                                    );
                                }
                                throw rollback;
                            }),
                        (error) => error === rollback,
                    );
                await assert.rejects(
                    () =>
                        sql.savepoint(async (save) => {
                            const report = await writeBudgetPlanInTransaction(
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
                            );
                            assert.ok("failures" in report);
                            if ("failures" in report) {
                                assert.match(
                                    report.failures[0].error,
                                    /same currency/,
                                );
                                assert.deepEqual(report.deletedBudgetIds, [
                                    income,
                                ]);
                            }
                            throw rollback;
                        }),
                    (error) => error === rollback,
                );
                assert.equal(
                    await revision(),
                    initialRevision,
                    "test savepoints restore revision after inspecting partial results",
                );
                const stillActive =
                    await sql`select id from stash.budget where id in ${sql([income, bill, retained, foreign])} and deleted_at is null`;
                assert.equal(
                    stillActive.length,
                    4,
                    "test savepoints restore all fixtures",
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
                    await sql`select id from stash.budget where id in ${sql([income, bill])} and deleted_at is not null`;
                assert.equal(archived.length, 2);
                const active =
                    await sql`select id from stash.budget where id in ${sql([retained, foreign])} and deleted_at is null`;
                assert.equal(
                    active.length,
                    2,
                    "omission never deletes another item or another owner's budget",
                );
                const routes = await sql<
                    { source_key: string; funding_source_key: string | null }[]
                >`select source_key,funding_source_key from stash.budget_assignment where "user"=${user}`;
                assert.deepEqual(Array.from(routes), [
                    {
                        source_key: `budget:${retained}`,
                        funding_source_key: null,
                    },
                ]);
                assert.notEqual(await revision(), initialRevision);
                const unavailable = await writeBudgetPlanInTransaction(
                    sql,
                    user,
                    budgetPlanCommandSchema.parse({
                        ...command,
                        requestId: randomUUID(),
                        expectedRevision: await revision(),
                    }),
                );
                assert.ok(
                    "failures" in unavailable &&
                        unavailable.failures.length === 2,
                );
                checked = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.equal(checked, true);
        console.log(
            "Bulk budget deletion ownership, partial outcomes, stale revisions, funding cleanup and retry checks passed (rolled back)",
        );
    } finally {
        await db.end({ timeout: 2 });
    }
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
