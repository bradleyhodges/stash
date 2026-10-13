/** Schema and fixture writes stay inside one rollback-only transaction. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inTransaction, transactionClient } from "../transaction";
import { recordLiabilityPayment, saveLiability } from "../wealth/liabilities";
import type { LiabilityInput } from "../wealth/types";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const migrationDirectory = "../setup/supabase/migrations";
    const migrations = readdirSync(migrationDirectory).filter((name) =>
        /^\d+_liability_performance\.sql$/.test(name),
    );
    assert.equal(
        migrations.length,
        1,
        "Expected exactly one liability performance migration",
    );
    const migration = readFileSync(
        join(migrationDirectory, migrations[0]),
        "utf8",
    );
    const backfillStart = migration.indexOf("with available as (");
    const backfillEnd = migration.indexOf(
        "\nselect public.capture_liability_bank_observations(id)",
        backfillStart,
    );
    assert.ok(
        backfillStart >= 0 && backfillEnd > backfillStart,
        "Expected the metadata backfill statement",
    );
    const backfill = migration.slice(backfillStart, backfillEnd);
    const ownerScope =
        "where l.deleted_at is null and upper(coalesce(b.currency,a.currency))=l.currency";
    assert.equal(
        backfill.split(ownerScope).length,
        2,
        "Backfill ownership scope must be unambiguous",
    );
    const fixtureBackfill = backfill.replace(
        ownerScope,
        `${ownerScope} and l."user"=$1 and l.id in ($2,$3)`,
    );
    const db = transactionClient(),
        rollback = Symbol("rollback");
    let verified = false;
    let deployedSchema = false;
    try {
        await inTransaction(async (sql) => {
            const [schema] = await sql<
                { deployed: boolean }[]
            >`select to_regclass('public.liability_observation') is not null as deployed`;
            deployedSchema = schema.deployed;
            const user = randomUUID(),
                other = randomUUID();
            for (const owner of [user, other])
                await sql`insert into public."User"(id,email,username) values(${owner},${`${owner}@example.invalid`},${owner})`;
            const [connection] = await sql<
                { id: string }[]
            >`insert into public.user_redbark("user",remote_id) values(${user},${randomUUID()}) returning id`;
            const [account] = await sql<
                { id: string }[]
            >`insert into public.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${randomUUID()},${user},${connection.id},'Fixture loan','AUD') returning id`;
            const payload = {
                lending_rate: "0.0629",
                lending_rates: [{ rate_type: "VARIABLE" }],
                loan_details: {
                    original_start_date: "2020-01-01",
                    original_loan_amount: "100000.00",
                    loan_end_date: "2040-01-01",
                    min_instalment_amount: "700.00",
                    repayment_frequency: "P1M",
                    repayment_type: "PRINCIPAL_AND_INTEREST",
                },
            };
            await sql`insert into public.redbark_account_details(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json(payload)},'2026-09-20T08:00:00Z','2026-09-20T08:00:00Z')`;
            await sql`insert into public.redbark_balance(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${account.id},${sql.json({ currency: "AUD", current: { amount: -9000000 } })},'2026-09-21T08:00:00Z','2026-09-21T08:00:00Z')`;
            const [legacy] = await sql<
                { id: string }[]
            >`insert into public.liability("user",name,type,start_balance,wealth_start_balance,wealth_interest_rate,wealth_minimum_payment,linked_account,balance_source) values(${user},'Legacy','loan',90000,90000,7,600,${account.id},'bank') returning id`;
            const [datedAccount] = await sql<
                { id: string }[]
            >`insert into public.redbark_account(remote_id,"user",user_redbark_id,name,currency) values(${randomUUID()},${user},${connection.id},'Dated loan','AUD') returning id`;
            await sql`insert into public.redbark_account_details(user_redbark_id,account_id,payload,observed_at,changed_at) values(${connection.id},${datedAccount.id},${sql.json(payload)},'2026-09-20T08:00:00Z','2026-09-20T08:00:00Z')`;
            const [dated] = await sql<
                { id: string }[]
            >`insert into public.liability("user",name,type,start_balance,start_date,linked_account,balance_source) values(${user},'Dated','loan',90000,'2019-01-01',${datedAccount.id},'bank') returning id`;
            if (!schema.deployed) await sql.unsafe(migration);
            // Rehearse the deployed-schema path too: only these disposable fixtures can be backfilled.
            await sql`update public.liability set start_date=case when id=${legacy.id} then null else start_date end,end_date=null,repayment_type=null,rate_type=null,synced_fields='{}' where "user"=${user} and id in (${legacy.id},${dated.id})`;
            await sql.unsafe(fixtureBackfill, [user, legacy.id, dated.id]);
            const [backfilled] = await sql<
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
            >`select start_date,end_date,repayment_type,rate_type,synced_fields,wealth_interest_rate,wealth_minimum_payment,wealth_start_balance from public.liability where id=${legacy.id}`;
            assert.equal(backfilled.start_date, "2020-01-01");
            assert.equal(backfilled.end_date, "2040-01-01");
            assert.equal(backfilled.repayment_type, "PRINCIPAL_AND_INTEREST");
            assert.equal(backfilled.rate_type, "VARIABLE");
            assert.deepEqual(backfilled.synced_fields, [
                "startDate",
                "endDate",
                "repaymentType",
                "rateType",
            ]);
            assert.equal(Number(backfilled.wealth_interest_rate), 7);
            assert.equal(Number(backfilled.wealth_minimum_payment), 600);
            assert.equal(Number(backfilled.wealth_start_balance), 90000);
            const [keptDate] = await sql<
                { start_date: string; synced_fields: string[] }[]
            >`select start_date,synced_fields from public.liability where id=${dated.id}`;
            assert.equal(keptDate.start_date, "2019-01-01");
            assert.ok(!keptDate.synced_fields.includes("startDate"));
            await sql`update public.liability set deleted_at=now() where id=${legacy.id}`;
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
                    >`select synced_fields,wealth_interest_rate,start_date,wealth_start_balance,wealth_minimum_payment from public.liability where id=${id}`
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
                >`select date,balance,interest_rate from public.liability_observation where liability_id=${id} order by date`;
            assert.deepEqual(
                (await observations()).map((row) => row.date),
                ["2026-09-20", "2026-09-21"],
            );
            assert.equal(Number((await observations())[1].balance), 90000);
            await sql`update public.redbark_balance set payload=${sql.json({ currency: "AUD", current: { amount: -8990000 } })},observed_at='2026-09-21T10:00:00Z' where account_id=${account.id}`;
            await sql`update public.redbark_balance set payload=${sql.json({ currency: "AUD", current: { amount: -9990000 } })},observed_at='2026-09-21T09:00:00Z' where account_id=${account.id}`;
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
            await sql`update public.redbark_account_details set payload=${sql.json({ ...payload, lending_rate: "0.09", loan_details: { ...payload.loan_details, min_instalment_amount: "750.00" } })},observed_at='2026-09-22T08:00:00Z' where account_id=${account.id}`;
            assert.equal(Number((await read()).wealth_interest_rate), 5);
            assert.equal(Number((await read()).wealth_minimum_payment), 750);
            await sql`update public.redbark_account_details set payload=${sql.json({ lending_rate: "garbage", loan_details: { min_instalment_amount: "NaN", repayment_frequency: "P1M" } })},observed_at='2026-09-23T08:00:00Z' where account_id=${account.id}`;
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
            >`select balance,date,interest_rate from public.liability_observation where liability_id=${manual} and source='payment'`;
            assert.equal(Number(paymentObservation.balance), 89900);
            assert.equal(paymentObservation.date, "2026-10-01");
            assert.equal(paymentObservation.interest_rate, null);
            const [currentObservation] = await sql<
                { balance: string; interest_rate: string; is_today: boolean }[]
            >`select balance,interest_rate,date=(now() at time zone 'Australia/Perth')::date as is_today from public.liability_observation where liability_id=${manual} and source='manual' order by observed_at desc limit 1`;
            assert.equal(Number(currentObservation.balance), 89900);
            assert.equal(Number(currentObservation.interest_rate), 7);
            assert.equal(currentObservation.is_today, true);
            const [security] = await sql<
                { rls: boolean; anon: boolean; authenticated: boolean }[]
            >`select relrowsecurity as rls,has_table_privilege('anon','public.liability_observation','SELECT') as anon,has_table_privilege('authenticated','public.liability_observation','SELECT') as authenticated from pg_class where oid='public.liability_observation'::regclass`;
            assert.deepEqual(security, {
                rls: true,
                anon: false,
                authenticated: false,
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
        `Liability terms, sync, durable observation dates, payment balances and access grants verified against ${deployedSchema ? "deployed" : "temporary"} schema. All test writes rolled back.`,
    );
}
main().catch((error) => {
    console.error({ message: error.message, code: error.code });
    process.exitCode = 1;
});
