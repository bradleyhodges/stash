import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { LiabilityInput } from "@repo/shared/wealth/types";
import { inTransaction, transactionClient } from "../transaction";
import { recordLiabilityPayment, saveLiability } from "../wealth/liabilities";

/** Checks loan terms and observations on the migrated schema and rolls back every fixture. */
const main = async (): Promise<void> => {
    if (!process.env.DATABASE_URL) process.loadEnvFile("../../apps/web/.env");

    const db = transactionClient();
    const rollback = Symbol("rollback");
    let verified = false;

    try {
        await inTransaction(async (sql) => {
            const [schema] = await sql<
                { installed: boolean }[]
            >`select to_regclass('stash.liability_observation') is not null as installed`;
            assert.ok(
                schema?.installed,
                "Apply the database migrations before running the liability performance fixture",
            );

            const user = randomUUID();
            const other = randomUUID();
            for (const owner of [user, other])
                await sql`insert into stash."user"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
            const [connection] = await sql<
                { id: string }[]
            >`insert into stash.user_redbark("user",remote_id) values(${user},${randomUUID()}) returning id`;
            const [account] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${randomUUID()},${user},${connection.id},'Fixture loan','AUD') returning id`;
            const payload = {
                lending_rate: "0.0629",
                lending_rates: [{ rate: "0.0629", rate_type: "VARIABLE" }],
                loan_details: {
                    original_start_date: "2020-01-01",
                    original_loan_amount: "100000.00",
                    loan_end_date: "2040-01-01",
                    min_instalment_amount: "700.00",
                    repayment_frequency: "P1M",
                    repayment_type: "PRINCIPAL_AND_INTEREST",
                },
            };
            await sql`insert into stash.redbark_account_details(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json(payload)},'2026-09-20T08:00:00Z','2026-09-20T08:00:00Z')`;
            await sql`insert into stash.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json({ currency: "AUD", current: { amount: -9000000 } })},'2026-09-21T08:00:00Z','2026-09-21T08:00:00Z')`;
            const [legacy] = await sql<
                { id: string }[]
            >`insert into stash.liability("user",name,type,start_balance,wealth_start_balance,wealth_interest_rate,wealth_minimum_payment,linked_account,balance_source) values(${user},'Legacy','loan',90000,90000,7,600,${account.id},'bank') returning id`;
            const [datedAccount] = await sql<
                { id: string }[]
            >`insert into stash.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${randomUUID()},${user},${connection.id},'Dated loan','AUD') returning id`;
            await sql`insert into stash.redbark_account_details(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${datedAccount.id},${sql.json(payload)},'2026-09-20T08:00:00Z','2026-09-20T08:00:00Z')`;
            const [dated] = await sql<
                { id: string }[]
            >`insert into stash.liability("user",name,type,start_balance,start_date,linked_account,balance_source) values(${user},'Dated','loan',90000,'2019-01-01',${datedAccount.id},'bank') returning id`;
            const input: LiabilityInput = {
                name: "Fixture mortgage",
                type: "mortgage",
                currency: "AUD",
                startBalance: 90000,
                currentBalance: 90000,
                interestRate: 7,
                minimumPayment: 600,
                frequency: "month",
                linkedAccountId: account.id,
                balanceSource: "bank",
            };

            // Sync missing loan metadata while keeping manually managed dates and financial terms
            await saveLiability(
                sql,
                user,
                {
                    ...input,
                    name: "Legacy",
                    syncedFields: [
                        "startDate",
                        "endDate",
                        "repaymentType",
                        "rateType",
                    ],
                },
                legacy.id,
            );
            await saveLiability(
                sql,
                user,
                {
                    ...input,
                    name: "Dated",
                    linkedAccountId: datedAccount.id,
                    syncedFields: ["endDate", "repaymentType", "rateType"],
                },
                dated.id,
            );
            const [synced] = await sql<
                {
                    start_date: string;
                    end_date: string;
                    repayment_type: string;
                    rate_type: string;
                    synced_fields: string[];
                    wealth_interest_rate: string;
                    wealth_minimum_payment: string;
                    wealth_start_balance: string;
                }[]
            >`select start_date,end_date,repayment_type,rate_type,synced_fields,wealth_interest_rate,wealth_minimum_payment,wealth_start_balance from stash.liability where id=${legacy.id}`;
            assert.equal(synced.start_date, "2020-01-01");
            assert.equal(synced.end_date, "2040-01-01");
            assert.equal(synced.repayment_type, "PRINCIPAL_AND_INTEREST");
            assert.equal(synced.rate_type, "VARIABLE");
            assert.deepEqual(synced.synced_fields, [
                "startDate",
                "endDate",
                "repaymentType",
                "rateType",
            ]);
            assert.equal(Number(synced.wealth_interest_rate), 7);
            assert.equal(Number(synced.wealth_minimum_payment), 600);
            assert.equal(Number(synced.wealth_start_balance), 90000);
            const [keptDate] = await sql<
                { start_date: string; synced_fields: string[] }[]
            >`select start_date,synced_fields from stash.liability where id=${dated.id}`;
            assert.equal(keptDate.start_date, "2019-01-01");
            assert.ok(!keptDate.synced_fields.includes("startDate"));
            await sql`update stash.liability set deleted_at=now() where id=${legacy.id}`;

            const id = await saveLiability(sql, user, input);
            const read = async () =>
                (
                    await sql<
                        {
                            synced_fields: string[];
                            wealth_interest_rate: string;
                            start_date: string;
                            wealth_start_balance: string;
                            wealth_minimum_payment: string;
                        }[]
                    >`select synced_fields,wealth_interest_rate,start_date,wealth_start_balance,wealth_minimum_payment from stash.liability where id=${id}`
                )[0];
            assert.equal((await read()).synced_fields.length, 7);
            assert.equal(Number((await read()).wealth_interest_rate), 6.29);
            assert.equal((await read()).start_date, "2020-01-01");
            const observations = () =>
                sql<
                    {
                        date: string;
                        balance: string | null;
                        interest_rate: string | null;
                    }[]
                >`select date,balance,interest_rate from stash.liability_observation where liability_id=${id} order by date`;
            assert.deepEqual(
                (await observations()).map((row) => row.date),
                ["2026-09-20", "2026-09-21"],
            );
            assert.equal(Number((await observations())[1].balance), 90000);
            await sql`update stash.redbark_balance set payload=${sql.json({ currency: "AUD", current: { amount: -8990000 } })},observed_at='2026-09-21T10:00:00Z' where account_id=${account.id}`;
            await sql`update stash.redbark_balance set payload=${sql.json({ currency: "AUD", current: { amount: -9990000 } })},observed_at='2026-09-21T09:00:00Z' where account_id=${account.id}`;
            assert.equal((await observations()).length, 2);
            assert.equal(Number((await observations())[1].balance), 89900);
            await saveLiability(
                sql,
                user,
                {
                    ...input,
                    syncedFields: ["minimumPayment"],
                    interestRate: 5,
                    startDate: "2020-01-01",
                },
                id,
            );
            await sql`update stash.redbark_account_details set payload=${sql.json({ ...payload, lending_rate: "0.09", loan_details: { ...payload.loan_details, min_instalment_amount: "750.00" } })},observed_at='2026-09-22T08:00:00Z' where account_id=${account.id}`;
            assert.equal(Number((await read()).wealth_interest_rate), 5);
            assert.equal(Number((await read()).wealth_minimum_payment), 750);
            await sql`update stash.redbark_account_details set payload=${sql.json({ lending_rate: "garbage", loan_details: { min_instalment_amount: "NaN", repayment_frequency: "P1M" } })},observed_at='2026-09-23T08:00:00Z' where account_id=${account.id}`;
            assert.equal(Number((await read()).wealth_minimum_payment), 750);
            await saveLiability(sql, user, input, id);
            assert.deepEqual((await read()).synced_fields, ["minimumPayment"]);
            await assert.rejects(
                saveLiability(sql, other, input),
                /unavailable or uses another currency/,
            );
            await assert.rejects(
                saveLiability(sql, user, { ...input, startDate: null }, id),
                /start date/i,
            );
            const manual = await saveLiability(sql, user, {
                ...input,
                linkedAccountId: null,
                balanceSource: "manual",
                startDate: "2025-01-01",
            });
            await recordLiabilityPayment(sql, user, {
                action: "liability.payment",
                requestId: randomUUID(),
                id: manual,
                principal: 100,
                interest: 10,
                fees: 0,
                date: "2026-10-01",
            });
            const [paymentObservation] = await sql<
                {
                    balance: string;
                    date: string;
                    interest_rate: string | null;
                }[]
            >`select balance,date,interest_rate from stash.liability_observation where liability_id=${manual} and source='payment'`;
            assert.equal(Number(paymentObservation.balance), 89900);
            assert.equal(paymentObservation.date, "2026-10-01");
            assert.equal(paymentObservation.interest_rate, null);
            const [currentObservation] = await sql<
                { balance: string; interest_rate: string; is_today: boolean }[]
            >`select balance,interest_rate,date=(now() at time zone 'Australia/Perth')::date as is_today from stash.liability_observation where liability_id=${manual} and source='manual' order by observed_at desc limit 1`;
            assert.equal(Number(currentObservation.balance), 89900);
            assert.equal(Number(currentObservation.interest_rate), 7);
            assert.equal(currentObservation.is_today, true);
            const [security] = await sql<
                {
                    rls: boolean;
                    public_select: boolean;
                    runtime_select: boolean;
                }[]
            >`
                select relrowsecurity as rls,
                    exists (
                        select 1
                        from aclexplode(coalesce(relacl, acldefault('r', relowner))) as permission
                        where permission.grantee = 0 and permission.privilege_type = 'SELECT'
                    ) as public_select,
                    has_table_privilege('stash_app', oid, 'SELECT') as runtime_select
                from pg_class where oid = 'stash.liability_observation'::regclass`;
            assert.deepEqual(security, {
                rls: true,
                public_select: false,
                runtime_select: true,
            });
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
        "Verified liability terms, sync, durable observation dates, payment balances and access grants on the native schema. All fixtures rolled back.",
    );
};
main().catch((error) => {
    console.error({ message: error.message, code: error.code });
    process.exitCode = 1;
});
