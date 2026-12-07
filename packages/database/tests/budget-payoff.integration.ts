/** Disposable, rollback-only coverage of payoff persistence, ownership and payee defaults. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { budgetPlanCommandSchema } from "@repo/shared/budget/schemas";
import type { LiabilityInput } from "@repo/shared/wealth/types";
import { writeBudgetPlanInTransaction } from "../budget/write";
import { inTransaction, transactionClient } from "../transaction";
import { saveLiability } from "../wealth/liabilities";

/** Exercises payoff persistence and ownership in a rollback-only transaction. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const db = transactionClient();
    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const user = randomUUID(),
                other = randomUUID();
            for (const owner of [user, other])
                await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
            const [connection] = await sql<
                { id: string }[]
            >`insert into stash.user_redbark("user",remote_id) values(${user},${randomUUID()}) returning id`;
            const [account] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency,institution_name) values(${randomUUID()},${user},${connection.id},'Loan','AUD','Fixture Bank') returning id`;
            const input: LiabilityInput = {
                name: "Mortgage",
                type: "mortgage",
                currency: "AUD",
                startBalance: 200000,
                currentBalance: 180000,
                interestRate: 6,
                minimumPayment: 1200,
                frequency: "month",
                linkedAccountId: account.id,
                balanceSource: "manual",
            };
            const id = await saveLiability(sql, user, input);
            const sourceKey = `liability:${id}`;
            const read = async () =>
                (
                    await sql<
                        { merchant: string; extra: number }[]
                    >`select merchant,extra_monthly_payment::float8 as extra from stash.budget_assignment where "user"=${user} and source_key=${sourceKey}`
                )[0];
            assert.equal((await read()).merchant, "Fixture Bank");
            const save = async (extra?: number, owner = user) => {
                const [state] = await sql<
                    { revision: string }[]
                >`select revision from stash.budget_editor_state where "user"=${owner}`;

                return writeBudgetPlanInTransaction(
                    sql,
                    owner,
                    budgetPlanCommandSchema.parse({
                        action: "items.save",
                        requestId: randomUUID(),
                        expectedRevision: state?.revision ?? "initial",
                        categoryOrder: ["Loan repayments"],
                        itemOrder: [sourceKey],
                        items: [
                            {
                                sourceKey,
                                category: "Loan repayments",
                                merchant: "Custom payee",
                                accountId: account.id,
                                fundingSourceKey: null,
                                priority: "essential",
                                ...(extra === undefined
                                    ? {}
                                    : { extraMonthlyPayment: extra }),
                            },
                        ],
                    }),
                );
            };
            await save(250.25);
            assert.equal((await read()).extra, 250.25);
            await save();
            assert.equal((await read()).extra, 250.25);
            await saveLiability(sql, user, input, id);
            assert.equal((await read()).merchant, "Custom payee");
            assert.equal((await read()).extra, 250.25);
            await sql`update stash.budget_assignment set merchant='' where "user"=${user} and source_key=${sourceKey}`;
            await saveLiability(sql, user, input, id);
            assert.equal((await read()).merchant, "Fixture Bank");
            // Bulk editor writes report inaccessible items as failures without changing either plan
            const denied = await save(100, other);
            assert.ok("savedSourceKeys" in denied);
            assert.deepEqual(denied.savedSourceKeys, []);
            assert.deepEqual(denied.failures, [
                {
                    kind: "item",
                    sourceKey,
                    error: "This source is no longer available",
                },
            ]);
            const forbiddenAssignment = await sql`
                select 1 from stash.budget_assignment
                where "user"=${other} and source_key=${sourceKey}`;
            assert.equal(forbiddenAssignment.length, 0);
            assert.equal((await read()).extra, 250.25);

            await assert.rejects(
                sql.savepoint(async (tx) => {
                    await tx`update stash.budget_assignment set extra_monthly_payment=-1 where "user"=${user} and source_key=${sourceKey}`;
                }),
                /budget_assignment_extra_payment_check/,
            );
            await save(0);
            assert.equal((await read()).extra, 0);
            const [unchanged] = await sql<
                { payment: number }[]
            >`select wealth_minimum_payment::float8 as payment from stash.liability where id=${id}`;
            assert.equal(unchanged.payment, 1200);
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await db.end();
    }
    assert.ok(verified);
    console.log(
        "Budget payoff persistence, ownership, payee defaults and rollback verified.",
    );
};

void main();
