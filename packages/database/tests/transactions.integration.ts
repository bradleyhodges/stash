import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
    readBillMatchingProjectionInTransaction,
    readBillRulesInTransaction,
} from "../budget-matching/read";
import {
    billTransactionKey,
    type TransactionIdentity,
} from "../budget-matching/types";
import { createPublicId, fromPublicId } from "../records/identifiers";
import { inTransaction, transactionClient } from "../transaction";
import type { RecurringSuggestionWithEvidence } from "../transactions/types";
import { writeTransactionInTransaction } from "../transactions/write";

/** Rule ownership and recurring decisions are verified using rolled-back isolated owners. */
async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient(),
        rollback = Symbol("rollback transaction fixtures");
    let verified = false;
    try {
        try {
            await inTransaction(async (sql) => {
                const user = `test-transactions-${randomUUID()}`,
                    other = `test-transactions-${randomUUID()}`;
                for (const id of [user, other])
                    await sql`insert into public."User"(id,email,username) values(${id},${`${id}@example.invalid`},${id})`;
                const [connection] =
                    await sql`insert into public.user_redbark("user",remote_id) values(${user},${`fixture-${user}`}) returning id`;
                const [account] = await sql<
                    { id: string }[]
                >`insert into public.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${`fixture-${user}`},${user},${connection.id},'Fixture account','AUD') returning id`;
                const seedTransactions: TransactionIdentity[] = [];
                for (const date of ["2026-08-01", "2026-09-01", "2026-10-01"]) {
                    const [payment] = await sql<
                        { id: string }[]
                    >`insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,changed_at,observed_at) values(${connection.id},${account.id},${`fixture-${date}`},${sql.json({ date, amount: { amount: -1999, currency: "AUD" }, status: "posted", description: "Fixture subscription payment", merchant_name: "Fixture subscription" })},now(),now()) returning id`;
                    seedTransactions.push({
                        connectionId: connection.id,
                        accountId: account.id,
                        transactionId: payment.id,
                    });
                }
                await sql`insert into public.redbark_category(user_redbark_id,remote_id,payload,observed_at,changed_at) values(${connection.id},'groceries','{"name":"Groceries"}',now(),now())`;
                const rule = {
                    id: fromPublicId("rule", createPublicId("rule")),
                    name: "Fixture rule",
                    pattern: "fixture",
                    category: "Groceries",
                    direction: "expense" as const,
                    isTransfer: false,
                    enabled: true,
                };
                await writeTransactionInTransaction(sql, user, {
                    action: "rule.save",
                    rule,
                });
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(sql, other, {
                            action: "rule.save",
                            rule: { ...rule, name: "Foreign rename" },
                        }),
                    /Rule is unavailable/,
                );
                await writeTransactionInTransaction(sql, other, {
                    action: "rule.delete",
                    id: rule.id,
                });
                const [saved] = await sql<
                    { name: string }[]
                >`select name from public.transaction_rule where id=${rule.id}`;
                assert.equal(saved.name, rule.name);
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(sql, user, {
                            action: "annotate",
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
                            category: "Groceries",
                            note: "",
                            isTransfer: false,
                        }),
                    /Transaction is unavailable/,
                );
                const suggestion = {
                    key: "a".repeat(64),
                    name: "Fixture subscription",
                    accountName: "Fixture",
                    direction: "expense",
                    amount: 19.99,
                    currency: "AUD",
                    frequency: "month",
                    nextDue: "2026-11-01",
                    occurrences: 3,
                    firstDate: "2026-08-01",
                    lastDate: "2026-10-01",
                    confidence: "high",
                    seedTransactions,
                } satisfies RecurringSuggestionWithEvidence;
                const command = {
                    action: "recurring.accept" as const,
                    key: suggestion.key,
                };
                await assert.rejects(
                    () =>
                        sql.savepoint(async (tx) => {
                            await writeTransactionInTransaction(
                                tx,
                                user,
                                command,
                                suggestion,
                            );
                            throw new Error("forced rollback");
                        }),
                    /forced rollback/,
                );
                const [{ count: rolledBack }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from public.budget where "user"=${user}`;
                assert.equal(rolledBack, 0);
                await writeTransactionInTransaction(
                    sql,
                    user,
                    command,
                    suggestion,
                );
                await writeTransactionInTransaction(sql, user, command);
                const [{ count }] = await sql<
                    { count: number }[]
                >`select count(*)::int as count from public.budget where "user"=${user}`;
                assert.equal(
                    count,
                    1,
                    "Retried recurring decisions cannot create duplicate budgets",
                );
                const [decision] = await sql<
                    { amount: string }[]
                >`select b.amount from public.recurring_decision d join public.budget b on b.id=d.budget_id where d."user"=${user}`;
                assert.equal(decision.amount, "19.99");
                const matching = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    matching.length,
                    1,
                    "Accepting a suggested bill creates one matching rule",
                );
                assert.deepEqual(
                    matching[0].rule.seedTransactions.map(
                        ({ links, ...identity }) => identity,
                    ),
                    seedTransactions,
                );
                assert.ok(
                    matching[0].rule.merchantId,
                    "The shared merchant is used for future matching",
                );
                assert.equal(matching[0].rule.amount, 19.99);
                const [assignment] = await sql<
                    { account_id: string; name: string }[]
                >`select a.account_id,p.name from public.budget_assignment a join public.payee p on p.id=a.payee_id and p."user"=a."user" where a."user"=${user}`;
                assert.deepEqual(assignment, {
                    account_id: account.id,
                    name: "Fixture subscription",
                });
                const projection =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-10-01",
                        "2026-11-01",
                    );
                assert.equal(
                    projection.links.get(
                        billTransactionKey(seedTransactions[2]),
                    )?.sourceKey,
                    matching[0].rule.sourceKey,
                );
                const [{ id: nextId }] = await sql<
                    { id: string }[]
                >`insert into public.redbark_transaction(user_redbark_id,account_id,remote_id,payload,changed_at,observed_at) values(${connection.id},${account.id},'fixture-next',${sql.json({ date: "2026-11-01", amount: { amount: -1999, currency: "AUD" }, status: "posted", description: "Fixture subscription payment", merchant_name: "Fixture subscription" })},now(),now()) returning id`;
                const next = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-11-01",
                    "2026-12-01",
                );
                assert.equal(
                    next.links.get(
                        billTransactionKey({
                            ...seedTransactions[0],
                            transactionId: nextId,
                        }),
                    )?.sourceKey,
                    matching[0].rule.sourceKey,
                    "New payments automatically match the accepted bill",
                );

                // A conflict happens after the budget insert and must roll it and its decision back.
                const conflict = { ...suggestion, key: "b".repeat(64) };
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeTransactionInTransaction(
                                tx,
                                user,
                                {
                                    action: "recurring.accept",
                                    key: conflict.key,
                                },
                                conflict,
                            ),
                        ),
                    /already linked to another bill/,
                );
                const [{ budgets, decisions, payees, rules }] = await sql<
                    {
                        budgets: number;
                        decisions: number;
                        payees: number;
                        rules: number;
                    }[]
                >`select
                    (select count(*)::int from public.budget where "user"=${user}) as budgets,
                    (select count(*)::int from public.recurring_decision where "user"=${user}) as decisions,
                    (select count(*)::int from public.payee where "user"=${user}) as payees,
                    (select count(*)::int from public.budget_matching_rule where "user"=${user}) as rules`;
                assert.deepEqual(
                    { budgets, decisions, payees, rules },
                    { budgets: 1, decisions: 1, payees: 1, rules: 1 },
                );
                await assert.rejects(
                    () =>
                        sql.savepoint((tx) =>
                            writeTransactionInTransaction(
                                tx,
                                other,
                                command,
                                suggestion,
                            ),
                        ),
                    /payments have changed/,
                );
                await writeTransactionInTransaction(
                    sql,
                    user,
                    { action: "recurring.dismiss", key: conflict.key },
                    conflict,
                );
                const [{ dismissedBudgets }] = await sql<
                    { dismissedBudgets: number }[]
                >`select count(*)::int as "dismissedBudgets" from public.budget where "user"=${user}`;
                assert.equal(
                    dismissedBudgets,
                    1,
                    "Dismissing creates neither a budget nor a rule",
                );
                const income = {
                    ...suggestion,
                    direction: "income" as const,
                    key: "c".repeat(64),
                    name: "Fixture income",
                };
                await writeTransactionInTransaction(
                    sql,
                    user,
                    { action: "recurring.accept", key: income.key },
                    income,
                );
                const incomeRules = await readBillRulesInTransaction(sql, user);
                assert.equal(
                    incomeRules.length,
                    1,
                    "Income suggestions retain their budget without an expense matching rule",
                );
                const [budget] = await sql<
                    { id: string }[]
                >`insert into public.budget("user",name,direction,amount,currency,frequency,next_due) values(${user},'One-off groceries','expense',100,'AUD','month','2026-10-01') returning id`;
                const [foreignBudget] = await sql<
                    { id: string }[]
                >`insert into public.budget("user",name,direction,amount,currency,frequency,next_due) values(${other},'Other owner','expense',100,'AUD','month','2026-10-01') returning id`;
                const annotation = {
                    action: "annotate" as const,
                    ...seedTransactions[2],
                    category: "Groceries",
                    note: "One payment",
                    isTransfer: false,
                    budgetItemId: budget.id,
                };
                for (const invalid of [
                    foreignBudget.id,
                    fromPublicId("budget", createPublicId("budget")),
                ])
                    await assert.rejects(
                        () =>
                            writeTransactionInTransaction(sql, user, {
                                ...annotation,
                                budgetItemId: invalid,
                            }),
                        /available budget item/,
                    );
                await assert.rejects(
                    () =>
                        writeTransactionInTransaction(sql, user, {
                            ...annotation,
                            isTransfer: true,
                        }),
                    /not a transfer/,
                );
                await sql`update public.budget set currency='USD' where id=${budget.id}`;
                await assert.rejects(
                    () => writeTransactionInTransaction(sql, user, annotation),
                    /currency/,
                );
                await sql`update public.budget set currency='AUD' where id=${budget.id}`;
                await writeTransactionInTransaction(sql, user, annotation);
                await writeTransactionInTransaction(sql, user, annotation);
                const attributed =
                    await readBillMatchingProjectionInTransaction(
                        sql,
                        user,
                        "2026-10-01",
                        "2026-11-01",
                    );
                assert.equal(
                    attributed.assignments.get(
                        billTransactionKey(seedTransactions[2]),
                    )?.budgetId,
                    budget.id,
                );
                assert.equal(
                    attributed.links.has(
                        billTransactionKey(seedTransactions[2]),
                    ),
                    false,
                    "Manual attribution must replace the automatic match",
                );
                assert.equal(
                    attributed.statuses.get(`budget:${budget.id}`)?.amount,
                    19.99,
                );
                assert.equal(
                    attributed.statuses.get(matching[0].rule.sourceKey)?.amount,
                    0,
                );
                assert.equal(
                    (await readBillRulesInTransaction(sql, user)).length,
                    1,
                    "Attribution must not create a rule",
                );
                const later = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-11-01",
                    "2026-12-01",
                );
                assert.equal(
                    later.assignments.size,
                    0,
                    "Attribution must not apply to the next payment",
                );
                await writeTransactionInTransaction(sql, user, {
                    ...annotation,
                    budgetItemId: null,
                });
                const cleared = await readBillMatchingProjectionInTransaction(
                    sql,
                    user,
                    "2026-10-01",
                    "2026-11-01",
                );
                assert.equal(cleared.assignments.size, 0);
                assert.equal(
                    cleared.links.get(billTransactionKey(seedTransactions[2]))
                        ?.sourceKey,
                    matching[0].rule.sourceKey,
                );
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        console.log(
            "Verified transaction rule ownership, missing receipt rejection and atomic retry-safe recurring budgets; fixtures rolled back.",
        );
    } finally {
        await db.end({ timeout: 1 });
    }
}
main().catch((error) => {
    console.error(
        error instanceof assert.AssertionError
            ? error.message
            : {
                  name: error?.name,
                  code: error?.code ?? "unknown",
                  message: error?.message ?? "Verification failed",
              },
    );
    process.exitCode = 1;
});
