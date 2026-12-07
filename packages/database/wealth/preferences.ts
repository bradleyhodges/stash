import "server-only";

import {
    type WealthPreferences,
    wealthPreferencesSchema,
} from "@repo/shared/wealth/preferences-schema";
import { queryRecordResult, sql } from "../drizzle/query";
import { DomainError, queryData, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import type { Tables } from "../types/supabase";

/** Missing preference rows inherit the same enabled default as new database rows. */
export const readWealthPreferences = async (
    userId: string,
    client?: DatabaseClient,
): Promise<WealthPreferences> => {
    const db = client ?? (await createDatabaseClient());
    const row = queryData(
        await queryRecordResult<
            Pick<
                Tables<"user_preferences">,
                "use_historical_loan_rate_scenarios"
            >
        >(
            db,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."use_historical_loan_rate_scenarios" from stash."user_preferences" t  where t."user" = ${userId} limit ${2} offset ${0}) q`,
            queryTimeout(),
        ),
    );

    return {
        useHistoricalRateScenarios:
            row?.use_historical_loan_rate_scenarios ?? true,
    };
};

/** Only this preference is updated; calendar, planning and integration settings are preserved. */
export const saveWealthPreferencesInTransaction = async (
    sql: Transaction,
    userId: string,
    input: WealthPreferences,
): Promise<WealthPreferences> => {
    const parsed = wealthPreferencesSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError(
            "Choose whether to use historical rate scenarios",
            400,
        );
    await lockOwner(sql, userId);
    await sql`insert into stash.user_preferences ("user",use_historical_loan_rate_scenarios)
        values (${userId},${parsed.data.useHistoricalRateScenarios})
        on conflict ("user") do update set
            use_historical_loan_rate_scenarios=excluded.use_historical_loan_rate_scenarios,
            modified_at=now()`;

    return parsed.data;
};

/** Idempotent account-scoped preference save. */
export const saveWealthPreferences = (
    userId: string,
    input: WealthPreferences,
): Promise<WealthPreferences> => {
    return inTransaction((sql) =>
        saveWealthPreferencesInTransaction(sql, userId, input),
    );
};
