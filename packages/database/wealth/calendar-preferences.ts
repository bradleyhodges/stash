import "server-only";

import {
    type FinancialCalendarPreferences,
    financialCalendarSchema,
} from "@repo/shared/wealth/financial-calendar";

import { queryRecordResult, sql } from "../drizzle/query";
import { getInstanceConfig } from "../instance-config";
import { DomainError, queryData, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import type { Tables } from "../types/supabase";

/** Existing accounts inherit July 1 and the instance time zone until they choose otherwise. */
export const readCalendarPreferences = async (
    userId: string,
    client?: DatabaseClient,
): Promise<FinancialCalendarPreferences> => {
    const db = client ?? (await createDatabaseClient());
    const row = queryData(
        await queryRecordResult<
            Pick<
                Tables<"user_preferences">,
                | "financial_year_start_month"
                | "financial_year_start_day"
                | "financial_calendar_timezone"
            >
        >(
            db,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (
        select financial_year_start_month, financial_year_start_day, financial_calendar_timezone
        from stash.user_preferences where "user" = ${userId} limit 1
    ) q`,
            queryTimeout(),
        ),
    );

    // Return the effective zone while keeping instance configuration private
    const timeZone =
        row?.financial_calendar_timezone ??
        (await getInstanceConfig()).timezone;
    return financialCalendarSchema.parse({
        startMonth: row?.financial_year_start_month ?? 7,
        startDay: row?.financial_year_start_day ?? 1,
        timeZone,
    });
};

/** Save only the calendar fields, serializing writes for the authenticated account. */
export const saveCalendarPreferencesInTransaction = async (
    sql: Transaction,
    userId: string,
    input: FinancialCalendarPreferences,
): Promise<FinancialCalendarPreferences> => {
    const parsed = financialCalendarSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError(
            "Choose a valid financial-year start date and time zone",
            400,
        );

    await lockOwner(sql, userId);
    await sql`insert into stash.user_preferences
        ("user", financial_year_start_month, financial_year_start_day, financial_calendar_timezone)
        values (${userId}, ${parsed.data.startMonth}, ${parsed.data.startDay}, ${parsed.data.timeZone})
        on conflict ("user") do update set
            financial_year_start_month = excluded.financial_year_start_month,
            financial_year_start_day = excluded.financial_year_start_day,
            financial_calendar_timezone = excluded.financial_calendar_timezone,
            modified_at = now()`;

    return parsed.data;
};

/** Idempotent calendar preference update; unrelated account preferences are preserved. */
export const saveCalendarPreferences = (
    userId: string,
    input: FinancialCalendarPreferences,
): Promise<FinancialCalendarPreferences> =>
    inTransaction((sql) =>
        saveCalendarPreferencesInTransaction(sql, userId, input),
    );
