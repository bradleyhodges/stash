import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { inTransaction, transactionClient } from "../transaction";
import { saveCalendarPreferencesInTransaction } from "../wealth/calendar-preferences";

/** Exercise real preference writes while rolling back every disposable account and setting. */
const main = async () => {
    const rollback = Symbol("rollback");
    let verified = false;
    try {
        await inTransaction(async (sql) => {
            const owner = randomUUID();
            const other = randomUUID();
            for (const user of [owner, other]) {
                await sql`insert into stash."user" (id,email,username) values (${user},${`${user}@example.invalid`},${user})`;
                await sql`insert into stash.user_preferences ("user",start_of_week,use_historical_loan_rate_scenarios) values (${user},1,false)
                    on conflict ("user") do update set start_of_week=1,use_historical_loan_rate_scenarios=false`;
            }
            const preferences = {
                startMonth: 4,
                startDay: 6,
                timeZone: "Europe/London",
            };
            for (let attempt = 0; attempt < 2; attempt++) {
                assert.deepEqual(
                    await saveCalendarPreferencesInTransaction(
                        sql,
                        owner,
                        preferences,
                    ),
                    preferences,
                );
                const [row] =
                    await sql`select financial_year_start_month,financial_year_start_day,financial_calendar_timezone,start_of_week,use_historical_loan_rate_scenarios from stash.user_preferences where "user"=${owner}`;
                assert.deepEqual(row, {
                    financial_year_start_month: 4,
                    financial_year_start_day: 6,
                    financial_calendar_timezone: "Europe/London",
                    start_of_week: 1,
                    use_historical_loan_rate_scenarios: false,
                });
            }
            const [untouched] =
                await sql`select financial_year_start_month,financial_year_start_day,financial_calendar_timezone from stash.user_preferences where "user"=${other}`;
            assert.deepEqual(untouched, {
                financial_year_start_month: 7,
                financial_year_start_day: 1,
                financial_calendar_timezone: null,
            });
            await assert.rejects(
                saveCalendarPreferencesInTransaction(sql, owner, {
                    ...preferences,
                    startMonth: 2,
                    startDay: 29,
                }),
                /valid financial-year/,
            );
            await assert.rejects(
                saveCalendarPreferencesInTransaction(
                    sql,
                    randomUUID(),
                    preferences,
                ),
                /Sign in/,
            );
            await sql`delete from stash.user_preferences where "user"=${owner}`;
            await saveCalendarPreferencesInTransaction(sql, owner, preferences);
            const [inserted] =
                await sql`select financial_year_start_month from stash.user_preferences where "user"=${owner}`;
            assert.equal(inserted.financial_year_start_month, 4);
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
        "Calendar preferences integration passed: retry safety, owner isolation, unrelated settings, missing row, validation; all fixtures rolled back.",
    );
};

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
