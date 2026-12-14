/** Exercises the real writer with disposable records in a rollback-only transaction. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { wealthCommandSchema } from "@repo/shared/wealth/schemas";
import { inTransaction, transactionClient } from "../transaction";
import { writeWealthInTransaction } from "../wealth/write";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const db = transactionClient();
    const rollback = Symbol("rollback");
    let verified = false;
    const user = `test-liability-link-${randomUUID()}`;
    const other = `test-liability-link-${randomUUID()}`;
    try {
        try {
            await inTransaction(async (sql) => {
                const connections = new Map<string, string>();
                for (const owner of [user, other]) {
                    await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
                    const [connection] = await sql<{ id: string }[]>`
                        insert into stash.user_redbark("user",remote_id) values(${owner},${randomUUID()}) returning id`;
                    assert.ok(connection);
                    connections.set(owner, connection.id);
                }
                const account = async (
                    currency: string,
                    balanceCurrency: string | null,
                    owner = user,
                    deleted = false,
                    balanceDeleted = false,
                ) => {
                    const connection = connections.get(owner);
                    assert.ok(connection);
                    const [account] = await sql<
                        { id: string }[]
                    >`insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency,deleted_at)
                        values(${randomUUID()},${owner},${connection},'Fixture loan account',${currency},${deleted ? "2026-10-01" : null}) returning id`;
                    assert.ok(account);
                    const id = account.id;
                    await sql`insert into stash.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at,deleted_at)
                        values(${connection},${id},${sql.json({ currency: balanceCurrency, current: { amount: -100 } })},now(),now(),${balanceDeleted ? "2026-10-01" : null})`;

                    return id;
                };
                const run = (input: object) =>
                    writeWealthInTransaction(
                        sql,
                        user,
                        wealthCommandSchema.parse({
                            ...input,
                            requestId: randomUUID(),
                        }),
                    );
                const liability = {
                    name: "Fixture mortgage",
                    type: "mortgage",
                    currency: "AUD",
                    startBalance: 100,
                    currentBalance: 100,
                    interestRate: 6,
                    minimumPayment: 10,
                    frequency: "month",
                    linkedAccountId: null,
                    balanceSource: "manual",
                };
                const create = (linkedAccountId: string | null) =>
                    run({
                        action: "liability.create",
                        liability: {
                            ...liability,
                            linkedAccountId,
                            balanceSource: "bank",
                        },
                    });
                // New lender assignments must use renamed presets and respect their removal
                await sql`update stash.category set name='Repayments' where "user"=${user} and preset='debt-payments'`;
                for (const expected of ["Repayments", "Uncategorised"]) {
                    const linked = await account("AUD", "AUD");
                    await sql`update stash.redbark_account set institution_name='Fixture lender' where id=${linked}`;
                    const loan = await create(linked);
                    const [assignment] =
                        await sql`select category from stash.budget_assignment
                        where "user"=${user} and source_key=${`liability:${loan.id}`}`;
                    assert.equal(assignment.category, expected);
                    await sql`delete from stash.category where "user"=${user} and preset='debt-payments'`;
                }

                const lowerCase = await account("aud", "aud");
                const manual = await run({
                    action: "liability.create",
                    liability,
                });
                const update = (linkedAccountId: string | null) =>
                    run({
                        action: "liability.update",
                        id: manual.id,
                        liability: {
                            ...liability,
                            linkedAccountId,
                            balanceSource: linkedAccountId ? "bank" : "manual",
                        },
                    });

                // Reproduces editing an existing manual loan to track a Redbark account.
                await update(lowerCase);
                const [saved] = await sql<
                    { linked_account: string; balance_source: string }[]
                >`
                    select linked_account,balance_source from stash.liability where id=${manual.id}`;
                assert.deepEqual(saved, {
                    linked_account: lowerCase,
                    balance_source: "bank",
                });
                await update(lowerCase);
                await assert.rejects(
                    create(lowerCase),
                    /already linked to a liability/,
                );

                // The balance currency takes precedence; missing/deleted balances fall back to the account.
                for (const linked of [
                    await account("AUD", "AuD"),
                    await account("usd", "aud"),
                    await account("aud", null),
                    await account("aud", "USD", user, false, true),
                ]) {
                    assert.ok((await create(linked)).id);
                }
                for (const linked of [
                    await account("aud", "usd"),
                    await account("usd", null),
                    await account("aud", "aud", other),
                    await account("aud", "aud", user, true),
                    "01ARZ3NDEKTSV4RRFFQ69G5FAV",
                ]) {
                    await assert.rejects(
                        create(linked),
                        /unavailable or uses another currency/,
                    );
                }
                await assert.rejects(create(null), /Choose a bank account/);
                const [source] = await sql<
                    { account_currency: string; balance_currency: string }[]
                >`
                    select a.currency as account_currency,b.currency as balance_currency
                    from stash.redbark_account a join stash.redbark_balance b
                    on b.account_id=a.id and b.user_redbark_id=a.user_redbark_id where a.id=${lowerCase}`;
                assert.deepEqual(source, {
                    account_currency: "aud",
                    balance_currency: "aud",
                });
                await update(null);
                const [unlinked] = await sql<
                    { linked_account: string | null; balance_source: string }[]
                >`
                    select linked_account,balance_source from stash.liability where id=${manual.id}`;
                assert.deepEqual(unlinked, {
                    linked_account: null,
                    balance_source: "manual",
                });
                assert.ok((await create(lowerCase)).id);
                verified = true;
                throw rollback;
            });
        } catch (error) {
            if (error !== rollback) throw error;
        }
        assert.ok(verified);
        const [{ count }] = await db<{ count: number }[]>`
            select count(*)::int as count from stash."user" where id in (${user},${other})`;
        assert.equal(count, 0);
        console.log(
            "Liability linking, currency normalization/fallback, ownership, account status, duplicate protection and unlinking passed. Fixtures rolled back.",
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
