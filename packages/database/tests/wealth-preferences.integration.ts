/** Disposable fixtures and preference writes are rolled back together. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inTransaction, transactionClient } from "../transaction";
import { saveWealthPreferencesInTransaction } from "../wealth/preferences";

async function main() {
    process.loadEnvFile("../../apps/web/.env");
    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const owner = randomUUID();
            const other = randomUUID();
            for (const user of [owner, other]) {
                await sql`insert into public."User" (id,email,username) values (${user},${`${user}@example.invalid`},${user})`;
                await sql`insert into public.user_preferences ("user",start_of_week) values (${user},1) on conflict ("user") do update set start_of_week=1`;
            }
            const [defaults] =
                await sql`select use_historical_loan_rate_scenarios from public.user_preferences where "user"=${owner}`;
            assert.equal(defaults.use_historical_loan_rate_scenarios, true);
            for (const value of [false, false, true]) {
                assert.deepEqual(
                    await saveWealthPreferencesInTransaction(sql, owner, {
                        useHistoricalRateScenarios: value,
                    }),
                    { useHistoricalRateScenarios: value },
                );
                const [row] =
                    await sql`select use_historical_loan_rate_scenarios,start_of_week from public.user_preferences where "user"=${owner}`;
                assert.equal(row.use_historical_loan_rate_scenarios, value);
                assert.equal(row.start_of_week, 1);
            }
            const [untouched] =
                await sql`select use_historical_loan_rate_scenarios from public.user_preferences where "user"=${other}`;
            assert.equal(untouched.use_historical_loan_rate_scenarios, true);
            await sql`delete from public.user_preferences where "user"=${owner}`;
            await saveWealthPreferencesInTransaction(sql, owner, {
                useHistoricalRateScenarios: false,
            });
            const [inserted] =
                await sql`select use_historical_loan_rate_scenarios from public.user_preferences where "user"=${owner}`;
            assert.equal(inserted.use_historical_loan_rate_scenarios, false);
            await assert.rejects(
                saveWealthPreferencesInTransaction(sql, randomUUID(), {
                    useHistoricalRateScenarios: true,
                }),
                /Sign in/,
            );
            verified = true;
            throw rollback;
        });
    } catch (error) {
        if (error !== rollback) throw error;
    } finally {
        await transactionClient().end();
    }
    assert.equal(verified, true);
    console.info(
        "Wealth preferences integration passed: default on, opt-out, retry, restore, unrelated settings, owner isolation, missing row, missing owner; fixtures rolled back.",
    );
}
main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
