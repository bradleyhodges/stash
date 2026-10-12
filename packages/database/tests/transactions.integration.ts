import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublicId, fromPublicId } from "../records/identifiers";
import { inTransaction, transactionClient } from "../transaction";
import type { RecurringSuggestion } from "../transactions/types";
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
                const suggestion: RecurringSuggestion = {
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
                };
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
