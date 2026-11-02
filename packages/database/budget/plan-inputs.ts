import "server-only";

import { queryResult, sql } from "../drizzle/query";
import { employerDto } from "../income/read";
import { collectRows, queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import { readTransactionCategories } from "../transactions/categories";
import type { Tables } from "../types/supabase";
import { readBankAccountContext } from "../wealth/accounts";

/** Complete plan inputs with only the columns and owned references used by composition. */
export async function readBudgetPlanInputs(
    client: DatabaseClient,
    user: string,
    signal?: AbortSignal,
) {
    const [
        budgets,
        jobs,
        rentals,
        debts,
        bank,
        assignments,
        allocations,
        goals,
        categories,
    ] = await Promise.all([
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"budget">,
                    | "id"
                    | "name"
                    | "direction"
                    | "amount"
                    | "currency"
                    | "frequency"
                    | "next_due"
                    | "additional_dates"
                    | "excluded_dates"
                >
            >(
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."direction", t."amount", t."currency", t."frequency", t."next_due", t."additional_dates", t."excluded_dates" from stash."budget" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"employment">,
                    | "id"
                    | "employer"
                    | "type"
                    | "status"
                    | "start_date"
                    | "resign_date"
                    | "end_date"
                    | "annual_salary"
                    | "net_pay"
                    | "next_pay_date"
                    | "pay_currency"
                    | "pay_frequency"
                    | "pay_day_of_week"
                    | "pay_day_of_month"
                    | "pay_day_of_month_2"
                    | "annual_bonus_amount"
                    | "annual_bonus_percent"
                    | "annual_bonus_pay_frequency"
                    | "au_super_percent"
                    | "au_tax_no_taxfree_threshold"
                    | "linked_pay_account"
                    | "pro_rata_casual_hours"
                    | "pro_rata_casual_unit"
                    | "pro_rata_casual_period"
                    | "au_salary_sacrifice_amount"
                    | "au_salary_sacrifice_frequency"
                    | "au_voluntary_super_amount"
                >
            >(
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."employer", t."type", t."status", t."start_date", t."resign_date", t."end_date", t."annual_salary", t."net_pay", t."next_pay_date", t."pay_currency", t."pay_frequency", t."pay_day_of_week", t."pay_day_of_month", t."pay_day_of_month_2", t."annual_bonus_amount", t."annual_bonus_percent", t."annual_bonus_pay_frequency", t."au_super_percent", t."au_tax_no_taxfree_threshold", t."linked_pay_account", t."pro_rata_casual_hours", t."pro_rata_casual_unit", t."pro_rata_casual_period", t."au_salary_sacrifice_amount", t."au_salary_sacrifice_frequency", t."au_voluntary_super_amount" from stash."employment" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"rental_income">,
                    | "id"
                    | "name"
                    | "property_id"
                    | "amount"
                    | "currency"
                    | "frequency"
                    | "start_date"
                    | "end_date"
                    | "next_due"
                    | "linked_account"
                    | "payment_provider"
                    | "payment_start_date"
                > & { property: Pick<Tables<"property">, "name"> }
            >(
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."property_id", t."amount", t."currency", t."frequency", t."start_date", t."end_date", t."next_due", t."linked_account", t."payment_provider", t."payment_start_date", case when "property".id is null then null else (select row_to_json(j) from (select "property"."name") j) end as "property" from stash."rental_income" t join stash."property" "property" on t.property_id = property.id where t."user" = ${user} and "property"."user" = ${user} and t."deleted_at" is null and "property"."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows((from, to) =>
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
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."deleted_at", t."name", t."linked_account", t."current_balance", t."start_balance", t."credit_minimum_percentage", t."wealth_type", t."type", t."synced_fields", t."currency", t."wealth_start_balance", t."wealth_interest_rate", t."interest_rate_annum", t."start_date", t."end_date", t."repayment_type", t."rate_type", t."next_payment_date", t."wealth_minimum_payment", t."min_payment_amount", t."credit_minimum_floor", t."wealth_frequency", t."min_payment_freq", t."balance_source" from stash."liability" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        readBankAccountContext(user, client, undefined, signal),
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"budget_assignment">,
                    | "source_key"
                    | "category"
                    | "merchant"
                    | "payee_id"
                    | "description"
                    | "tags"
                    | "show_in_bills_calendar"
                    | "notify_upcoming_payments"
                    | "account_id"
                    | "funding_source_key"
                    | "priority"
                    | "extra_monthly_payment"
                >
            >(
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."source_key", t."category", t."merchant", t."payee_id", t."description", t."tags", t."show_in_bills_calendar", t."notify_upcoming_payments", t."account_id", t."funding_source_key", t."priority", t."extra_monthly_payment" from stash."budget_assignment" t  where t."user" = ${user} order by t."source_key" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"budget_allocation">,
                    | "id"
                    | "name"
                    | "preset"
                    | "mode"
                    | "amount"
                    | "currency"
                    | "account_id"
                    | "goal_id"
                    | "enabled"
                >
            >(
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."preset", t."mode", t."amount", t."currency", t."account_id", t."goal_id", t."enabled" from stash."budget_allocation" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"wealth_goal">,
                    | "id"
                    | "name"
                    | "currency"
                    | "target_amount"
                    | "saved_amount"
                    | "target_date"
                >
            >(
                client,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."currency", t."target_amount", t."saved_amount", t."target_date" from stash."wealth_goal" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        readTransactionCategories(user, client, signal),
    ]);
    // Archived employer names remain available only through this owner's employment references.
    const ids = [
        ...new Set(jobs.flatMap((job) => (job.employer ? [job.employer] : []))),
    ];
    const employers: ReturnType<typeof employerDto>[] = [];
    for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const [privateRows, sharedRows] = await Promise.all([
            collectRows((from, to) =>
                queryResult<
                    Pick<
                        Tables<"employer">,
                        "id" | "legal_name" | "au_abn" | "domain" | "user"
                    >
                >(
                    client,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."legal_name", t."au_abn", t."domain", t."user" from stash."employer" t  where t."user" = ${user} and t."id" = any(${sql.param(batch)}) order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(signal),
                ),
            ),
            collectRows((from, to) =>
                queryResult<
                    Pick<
                        Tables<"employer">,
                        "id" | "legal_name" | "au_abn" | "domain" | "user"
                    >
                >(
                    client,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."legal_name", t."au_abn", t."domain", t."user" from stash."employer" t  where t."user" is null and t."id" = any(${sql.param(batch)}) order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(signal),
                ),
            ),
        ]);
        employers.push(
            ...privateRows.map(employerDto),
            ...sharedRows.map(employerDto),
        );
    }

    return {
        budgets,
        jobs,
        rentals,
        debts,
        accounts: bank.accounts,
        detailsByAccount: bank.detailsByAccount,
        assignments,
        allocations,
        goals,
        categories,
        employers,
    };
}
