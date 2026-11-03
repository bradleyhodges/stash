/** Rollback-only coverage of nonempty recurrence arrays through both budget write paths. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import type { Budget } from "@repo/shared/wealth/types";
import { recurrenceBetween } from "../budget/recurrence";
import { recurringSchedule } from "../budget/schedule";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { closeDatabase, inTransaction } from "../transaction";
import { writeBudget } from "../wealth/planning";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const user = randomUUID();
            await sql`insert into stash."user"(id,email,username) values(${user},${`${user}@example.invalid`},${user})`;
            const input = {
                name: "Recurrence fixture",
                direction: "expense" as const,
                amount: 10,
                currency: "AUD",
                frequency: "month" as const,
                nextDue: "2028-01-31",
                additionalDates: ["2028-02-15"],
                excludedDates: ["2028-02-29"],
            };
            const id = await writeBudget(sql, user, {
                requestId: randomUUID(),
                action: "budget.create",
                budget: input,
            });
            const read = async () =>
                (
                    await sql<
                        { data: Budget }[]
                    >`select data from stash.budget_dto where "user"=${user} and id=${id}`
                )[0].data;
            assert.deepEqual(
                (await read()).additionalDates,
                input.additionalDates,
            );
            assert.deepEqual((await read()).excludedDates, input.excludedDates);
            const [state] =
                await sql`select revision from stash.budget_editor_state where "user"=${user}`;
            const command = budgetPlanCommandSchema.parse({
                action: "items.save",
                requestId: randomUUID(),
                expectedRevision: state?.revision ?? "initial",
                categoryOrder: ["Uncategorised"],
                itemOrder: [`budget:${id}`],
                items: [
                    {
                        sourceKey: `budget:${id}`,
                        category: "Uncategorised",
                        merchant: "",
                        accountId: null,
                        fundingSourceKey: null,
                        priority: "essential",
                        budget: {
                            id,
                            ...input,
                            additionalDates: ["2028-02-14", "2028-03-01"],
                            excludedDates: ["2028-01-31", "2028-02-29"],
                        },
                    },
                ],
            });
            const result = await writeBudgetPlanInTransaction(
                sql,
                user,
                command,
            );
            assert.ok(
                "failures" in result && result.failures.length === 0,
                JSON.stringify(result),
            );
            assert.deepEqual(
                await writeBudgetPlanInTransaction(sql, user, command),
                result,
            );
            const stored = await read();
            assert.deepEqual(stored.additionalDates, [
                "2028-02-14",
                "2028-03-01",
            ]);
            assert.deepEqual(stored.excludedDates, [
                "2028-01-31",
                "2028-02-29",
            ]);
            assert.deepEqual(
                recurrenceBetween(
                    recurringSchedule(stored.nextDue, stored.frequency),
                    "2028-01-01",
                    "2028-03-31",
                    stored,
                ),
                ["2028-02-14", "2028-03-01", "2028-03-31"],
            );
            const {
                additionalDates: _additional,
                excludedDates: _excluded,
                ...legacyInput
            } = input;
            await writeBudget(sql, user, {
                requestId: randomUUID(),
                action: "budget.update",
                id,
                budget: legacyInput,
            });
            assert.deepEqual(
                (await read()).additionalDates,
                stored.additionalDates,
                "older clients preserve stored exceptions",
            );
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await closeDatabase();
    }
    assert.ok(verified);
    console.log(
        "Verified recurrence creation, editor upsert, retry, read and legacy update preservation; rolled back fixtures.",
    );
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
