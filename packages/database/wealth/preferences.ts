import "server-only";
import { DomainError, queryData, queryTimeout } from "../query";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { inTransaction, lockOwner, type Transaction } from "../transaction";
import {
    type WealthPreferences,
    wealthPreferencesSchema,
} from "./preferences-schema";

/** Missing preference rows inherit the same enabled default as new database rows. */
export async function readWealthPreferences(
    userId: string,
    client?: SupabaseClient,
): Promise<WealthPreferences> {
    const db = client ?? (await createSupabaseServiceClient());
    const row = queryData(
        await db
            .from("user_preferences")
            .select("use_historical_loan_rate_scenarios")
            .eq("user", userId)
            .abortSignal(queryTimeout())
            .maybeSingle(),
    );
    return {
        useHistoricalRateScenarios:
            row?.use_historical_loan_rate_scenarios ?? true,
    };
}

/** Only this preference is updated; calendar, planning and integration settings are preserved. */
export async function saveWealthPreferencesInTransaction(
    sql: Transaction,
    userId: string,
    input: WealthPreferences,
): Promise<WealthPreferences> {
    const parsed = wealthPreferencesSchema.safeParse(input);
    if (!parsed.success)
        throw new DomainError(
            "Choose whether to use historical rate scenarios",
            400,
        );
    await lockOwner(sql, userId);
    await sql`insert into public.user_preferences ("user",use_historical_loan_rate_scenarios)
        values (${userId},${parsed.data.useHistoricalRateScenarios})
        on conflict ("user") do update set
            use_historical_loan_rate_scenarios=excluded.use_historical_loan_rate_scenarios,
            modified_at=now()`;
    return parsed.data;
}

/** Idempotent account-scoped preference save. */
export function saveWealthPreferences(
    userId: string,
    input: WealthPreferences,
) {
    return inTransaction((sql) =>
        saveWealthPreferencesInTransaction(sql, userId, input),
    );
}
