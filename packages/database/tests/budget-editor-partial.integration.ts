import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { createPublicId, fromPublicId } from "@repo/shared/records/identifiers";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { inTransaction, transactionClient } from "../transaction";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const rollback = Symbol("rollback");
    try {
        await inTransaction(async (sql) => {
            const [installed] =
                await sql`select to_regclass('stash.payee') as payee,exists(select 1 from information_schema.columns where table_schema='public' and table_name='budget_assignment' and column_name='description') as notes`;
            if (!installed.payee)
                await sql.unsafe(
                    await readFile(
                        "../setup/supabase/migrations/20261013142044_user_payees.sql",
                        "utf8",
                    ),
                );
            if (!installed.notes)
                await sql.unsafe(
                    await readFile(
                        "../setup/supabase/migrations/20261013142047_budget_item_notes.sql",
                        "utf8",
                    ),
                );
            const user = randomUUID(),
                other = randomUUID();
            for (const owner of [user, other])
                await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
            const good = fromPublicId("budget", createPublicId("budget"));
            const bad = fromPublicId("budget", createPublicId("budget"));
            const foreign = fromPublicId("budget", createPublicId("budget"));
            for (const id of [good, bad, foreign])
                await sql`insert into stash.budget(id,"user",name,direction,amount,currency,frequency,next_due) values(${id},${id === foreign ? other : user},'Partial fixture','expense',100,'AUD','month','2026-10-01')`;
            const item = (id: string, accountId: string | null = null) => ({
                sourceKey: `budget:${id}`,
                category: "Uncategorised",
                merchant: "Test provider",
                description: "Annual policy",
                tags: ["household", "insurance"],
                accountId,
                fundingSourceKey: null,
                priority: "essential",
                budget: {
                    id,
                    name: "Edited fixture",
                    direction: "expense",
                    amount: 200,
                    currency: "AUD",
                    frequency: "two-months",
                    nextDue: "2026-11-01",
                },
            });
            const [state] =
                await sql`select revision from stash.budget_editor_state where "user"=${user}`;
            const command = budgetPlanCommandSchema.parse({
                action: "items.save",
                requestId: randomUUID(),
                expectedRevision: state?.revision ?? "initial",
                items: [
                    item(good),
                    item(
                        bad,
                        fromPublicId("account", createPublicId("account")),
                    ),
                ],
                categoryOrder: ["Uncategorised"],
                itemOrder: [`budget:${good}`, `budget:${bad}`],
                deletedBudgetIds: [foreign],
                matchingRules: [
                    {
                        id: fromPublicId(
                            "matching_rule",
                            createPublicId("matching_rule"),
                        ),
                        sourceKey: `budget:${good}`,
                        name: "Missing history",
                        enabled: true,
                        currency: "AUD",
                        merchantId: null,
                        merchantName: "Provider",
                        amount: null,
                        amountTolerance: 0,
                        intervalDays: null,
                        intervalToleranceDays: 0,
                        descriptionKeywords: [],
                        seedTransactions: [
                            {
                                connectionId: fromPublicId(
                                    "connection",
                                    createPublicId("connection"),
                                ),
                                accountId: fromPublicId(
                                    "account",
                                    createPublicId("account"),
                                ),
                                transactionId: fromPublicId(
                                    "txn",
                                    createPublicId("txn"),
                                ),
                            },
                        ],
                    },
                ],
            });
            const result = await writeBudgetPlanInTransaction(
                sql,
                user,
                command,
            );
            assert.ok("savedSourceKeys" in result);
            if (!("savedSourceKeys" in result))
                throw new Error("Missing save report");
            assert.deepEqual(result.savedSourceKeys, [`budget:${good}`]);
            assert.equal(result.failures.length, 3);
            assert.deepEqual(
                await writeBudgetPlanInTransaction(sql, user, command),
                result,
                "retries return the original partial outcome",
            );
            const rows = await sql<
                { id: string; amount: string; deleted_at: string | null }[]
            >`select id,amount,deleted_at from stash.budget where id in ${sql([good, bad, foreign])}`;
            assert.equal(Number(rows.find((r) => r.id === good)?.amount), 200);
            assert.equal(
                Number(rows.find((r) => r.id === bad)?.amount),
                100,
                "a failed item's source and metadata roll back together",
            );
            assert.equal(
                rows.find((r) => r.id === foreign)?.deleted_at,
                null,
                "foreign data is unchanged",
            );
            const [assignment] =
                await sql`select a.description,a.tags,p.name from stash.budget_assignment a join stash.payee p on p.id=a.payee_id and p."user"=a."user" where a."user"=${user} and a.source_key=${`budget:${good}`}`;
            assert.deepEqual(assignment.tags, ["household", "insurance"]);
            assert.equal(assignment.description, "Annual policy");
            assert.equal(assignment.name, "Test provider");
            await assert.rejects(
                () =>
                    writeBudgetPlanInTransaction(sql, user, {
                        ...command,
                        requestId: randomUUID(),
                    }),
                /changed while/,
            );
            const retry = budgetPlanCommandSchema.parse({
                ...command,
                requestId: randomUUID(),
                expectedRevision: result.revision,
                items: [item(bad)],
                deletedBudgetIds: [],
                matchingRules: [],
            });
            const retried = await writeBudgetPlanInTransaction(
                sql,
                user,
                retry,
            );
            assert.ok("failures" in retried && retried.failures.length === 0);
            await sql`update stash.budget set direction='income' where id=${good}`;
            await sql`update stash.budget_assignment set funding_source_key=${`budget:${good}`} where "user"=${user} and source_key=${`budget:${bad}`}`;
            const [fundedState] =
                await sql`select revision from stash.budget_editor_state where "user"=${user}`;
            const graph = await writeBudgetPlanInTransaction(
                sql,
                user,
                budgetPlanCommandSchema.parse({
                    ...retry,
                    requestId: randomUUID(),
                    expectedRevision: fundedState.revision,
                    items: [
                        { ...item(bad), fundingSourceKey: `budget:${good}` },
                        item(good),
                    ],
                }),
            );
            const [funding] =
                await sql`select direction from stash.budget where id=${good}`;
            assert.equal(
                funding.direction,
                "income",
                "a source change must not invalidate saved funding relationships",
            );
            assert.ok(
                "failures" in graph &&
                    graph.failures.some(
                        (f) => f.sourceKey === `budget:${good}`,
                    ),
            );
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await transactionClient().end({ timeout: 2 });
    }
    console.log(
        "Partial saves preserve successful items, isolate failures, protect ownership and safely retry (rolled back)",
    );
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
