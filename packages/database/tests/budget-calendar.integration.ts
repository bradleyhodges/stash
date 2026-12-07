import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { inTransaction, transactionClient } from "../transaction";
import { writeWealthInTransaction } from "../wealth/write";

/** Calendar preferences use the same owner lock and retry ledger as budget editing. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const rollback = Symbol("rollback");
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                // Require both calendar fields from the migrated native table
                const installed = await sql<{ column_name: string }[]>`
                    select column_name from information_schema.columns
                    where table_schema = 'stash' and table_name = 'budget_assignment'
                        and column_name in ('notify_upcoming_payments', 'show_in_bills_calendar')
                    order by column_name`;
                assert.deepEqual(
                    installed.map((column) => column.column_name),
                    ["notify_upcoming_payments", "show_in_bills_calendar"],
                );

                const user = randomUUID(),
                    other = randomUUID();
                for (const id of [user, other])
                    await sql`insert into stash."user"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const [bill] = await sql<
                    { id: string }[]
                >`insert into stash.budget("user",name,direction,amount,currency,frequency,next_due) values(${user},'Fixture bill','expense',23,'AUD','month','2026-11-01') returning id`;
                const sourceKey = `budget:${bill.id}`;
                const command = budgetPlanCommandSchema.parse({
                    action: "calendar.save",
                    requestId: randomUUID(),
                    preferences: {
                        sourceKey,
                        showInBillsCalendar: false,
                        notifyUpcomingPayments: true,
                    },
                });
                assert.ok(command.action === "calendar.save");
                const saved = await writeBudgetPlanInTransaction(
                    sql,
                    user,
                    command,
                );
                assert.deepEqual(
                    await writeBudgetPlanInTransaction(sql, user, command),
                    saved,
                );
                const preferences = async () =>
                    (
                        await sql<
                            {
                                show_in_bills_calendar: boolean;
                                notify_upcoming_payments: boolean;
                                category: string;
                                merchant: string;
                            }[]
                        >`select show_in_bills_calendar,notify_upcoming_payments,category,merchant from stash.budget_assignment where "user"=${user} and source_key=${sourceKey}`
                    )[0];
                assert.deepEqual(await preferences(), {
                    show_in_bills_calendar: false,
                    notify_upcoming_payments: true,
                    category: "Uncategorised",
                    merchant: "",
                });
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeBudgetPlanInTransaction(tx, other, {
                                ...command,
                                requestId: randomUUID(),
                            }),
                        ),
                    /no longer available/,
                );
                const [{ revision }] = await sql<
                    { revision: string }[]
                >`select revision from stash.budget_editor_state where "user"=${user}`;
                await writeBudgetPlanInTransaction(
                    sql,
                    user,
                    budgetPlanCommandSchema.parse({
                        action: "items.save",
                        requestId: randomUUID(),
                        expectedRevision: revision,
                        items: [
                            {
                                sourceKey,
                                category: "Subscriptions",
                                merchant: "Fixture payee",
                                accountId: null,
                                fundingSourceKey: null,
                                priority: "essential",
                            },
                        ],
                        itemOrder: [sourceKey],
                        categoryOrder: ["Subscriptions"],
                    }),
                );
                assert.deepEqual(await preferences(), {
                    show_in_bills_calendar: false,
                    notify_upcoming_payments: true,
                    category: "Subscriptions",
                    merchant: "Fixture payee",
                });
                await writeBudgetPlanInTransaction(sql, user, {
                    ...command,
                    requestId: randomUUID(),
                    preferences: {
                        sourceKey,
                        showInBillsCalendar: true,
                        notifyUpcomingPayments: false,
                    },
                });
                assert.deepEqual(await preferences(), {
                    show_in_bills_calendar: true,
                    notify_upcoming_payments: false,
                    category: "Subscriptions",
                    merchant: "Fixture payee",
                });
                const [after] = await sql<
                    { amount: string; revision: string }[]
                >`select b.amount,s.revision from stash.budget b join stash.budget_editor_state s on s."user"=b."user" where b.id=${bill.id}`;
                assert.equal(after.amount, "23.00");
                assert.notEqual(after.revision, revision);
                const explicit = await writeBudgetPlanInTransaction(
                    sql,
                    user,
                    budgetPlanCommandSchema.parse({
                        action: "items.save",
                        requestId: randomUUID(),
                        expectedRevision: after.revision,
                        items: [
                            {
                                sourceKey,
                                category: "Subscriptions",
                                merchant: "Fixture payee",
                                accountId: null,
                                fundingSourceKey: null,
                                priority: "essential",
                                showInBillsCalendar: false,
                                notifyUpcomingPayments: true,
                            },
                        ],
                        itemOrder: [sourceKey],
                        categoryOrder: ["Subscriptions"],
                    }),
                );
                assert.equal(explicit.success, true);
                assert.equal(
                    (await preferences()).show_in_bills_calendar,
                    false,
                );
                assert.equal(
                    (await preferences()).notify_upcoming_payments,
                    true,
                );
                const budget = {
                    name: "Fixture other income",
                    direction: "income",
                    amount: 50,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-11-15",
                    showInBillsCalendar: false,
                    notifyUpcomingPayments: true,
                };
                const created = await writeWealthInTransaction(
                    sql,
                    user,
                    wealthCommandSchema.parse({
                        action: "budget.create",
                        requestId: randomUUID(),
                        budget,
                    }),
                );
                const [createdPreferences] =
                    await sql`select show_in_bills_calendar,notify_upcoming_payments from stash.budget_assignment where "user"=${user} and source_key=${`budget:${created.id}`}`;
                assert.deepEqual(createdPreferences, {
                    show_in_bills_calendar: false,
                    notify_upcoming_payments: true,
                });
                await writeWealthInTransaction(
                    sql,
                    user,
                    wealthCommandSchema.parse({
                        action: "budget.update",
                        requestId: randomUUID(),
                        id: created.id,
                        budget: {
                            ...budget,
                            showInBillsCalendar: true,
                            notifyUpcomingPayments: false,
                        },
                    }),
                );
                const [updatedPreferences] =
                    await sql`select show_in_bills_calendar,notify_upcoming_payments from stash.budget_assignment where "user"=${user} and source_key=${`budget:${created.id}`}`;
                assert.deepEqual(updatedPreferences, {
                    show_in_bills_calendar: true,
                    notify_upcoming_payments: false,
                });
                await sql`update stash.budget set deleted_at=now() where id=${bill.id}`;
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeBudgetPlanInTransaction(tx, user, {
                                ...command,
                                requestId: randomUUID(),
                            }),
                        ),
                    /no longer available/,
                );
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        console.log(
            "Verified calendar preference ownership, retry safety, revision invalidation and preservation through legacy budget saves; fixtures rolled back.",
        );
    } finally {
        await transactionClient().end({ timeout: 1 });
    }
};

main().catch((error) => {
    console.error(
        error instanceof Error ? error.message : "Verification failed",
    );
    process.exitCode = 1;
});
