import "server-only";

import { recordHref } from "@repo/shared/records/links";
import { queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { readBankAccounts } from "./accounts";
import { liabilityDto } from "./read";

/** Lightweight owned options, independent of the portfolio's current page. */
export const readAssetBudgetOptions = async (
    user: string,
    client?: DatabaseClient,
): Promise<
    (Pick<Tables<"budget">, "id" | "name" | "currency"> & { href: string })[]
> => {
    const db = client ?? (await createDatabaseClient());
    const signal = queryTimeout();
    const rows = await collectRows(
        (from, to) =>
            queryResult<Pick<Tables<"budget">, "id" | "name" | "currency">>(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."currency" from stash."budget" t  where t."user" = ${user} and t."direction" = ${"expense"} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                signal,
            ),
        2000,
    );

    return rows.map((row) => ({ ...row, href: recordHref("budget", row.id) }));
};

/** All active loan choices, including splits outside the current portfolio page. */
export const readAssetLoanOptions = async (
    user: string,
    client?: DatabaseClient,
): Promise<ReturnType<typeof liabilityDto>[]> => {
    const db = client ?? (await createDatabaseClient());
    const signal = queryTimeout();
    const rows = await collectRows(
        (from, to) =>
            queryResult<
                Pick<
                    Tables<"liability">,
                    | "id"
                    | "deleted_at"
                    | "name"
                    | "linked_account"
                    | "current_balance"
                    | "start_balance"
                    | "credit_minimum_percentage"
                    | "wealth_type"
                    | "type"
                    | "synced_fields"
                    | "currency"
                    | "wealth_start_balance"
                    | "wealth_interest_rate"
                    | "interest_rate_annum"
                    | "start_date"
                    | "end_date"
                    | "repayment_type"
                    | "rate_type"
                    | "next_payment_date"
                    | "wealth_minimum_payment"
                    | "min_payment_amount"
                    | "credit_minimum_floor"
                    | "wealth_frequency"
                    | "min_payment_freq"
                    | "balance_source"
                >
            >(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."name", t."linked_account", t."current_balance", t."start_balance", t."credit_minimum_percentage", t."wealth_type", t."type", t."synced_fields", t."currency", t."wealth_start_balance", t."wealth_interest_rate", t."interest_rate_annum", t."start_date", t."end_date", t."repayment_type", t."rate_type", t."next_payment_date", t."wealth_minimum_payment", t."min_payment_amount", t."credit_minimum_floor", t."wealth_frequency", t."min_payment_freq", t."balance_source" from stash."liability" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                signal,
            ),
        2000,
    );
    const accounts = await readBankAccounts(
        user,
        db,
        rows.flatMap((row) => (row.linked_account ? [row.linked_account] : [])),
    );

    return rows.map((row) => liabilityDto(row, accounts));
};
