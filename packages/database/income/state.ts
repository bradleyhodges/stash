import "server-only";

import type { IncomeState } from "@repo/shared/income/types";
import { queryRecordResult, queryResult, sql } from "../drizzle/query";
import { getInstanceConfig } from "../instance-config";
import { queryData, queryTimeout } from "../query";
import type { DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import {
    accountDto,
    employerDto,
    employmentDto,
    propertyDto,
    rentalDto,
    ruleDto,
    stripeDto,
} from "./dto";
import {
    byId,
    employerReferences,
    incomeAccountsQuery,
    incomeEmployersQuery,
    incomePage,
    incomePropertiesQuery,
    incomeReferences,
    incomeRentalsQuery,
    unique,
} from "./queries";

const MAX_INCOME_RULES = 200;

/** Load one page per income section plus the owned records referenced outside those pages. */
export const readIncomePage = async (
    db: DatabaseClient,
    user: string,
    page: number,
    limit: number,
): Promise<IncomeState> => {
    const [
        jobs,
        companies,
        rentals,
        rules,
        accounts,
        properties,
        stripe,
        pref,
        key,
        config,
    ] = await Promise.all([
        incomePage(
            (from, to) =>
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
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."employment" t  where t."user" = ${user} and t."deleted_at" is null) as count from (select t."id", t."employer", t."type", t."status", t."start_date", t."resign_date", t."end_date", t."annual_salary", t."net_pay", t."next_pay_date", t."pay_currency", t."pay_frequency", t."pay_day_of_week", t."pay_day_of_month", t."pay_day_of_month_2", t."annual_bonus_amount", t."annual_bonus_percent", t."annual_bonus_pay_frequency", t."au_super_percent", t."au_tax_no_taxfree_threshold", t."linked_pay_account", t."pro_rata_casual_hours", t."pro_rata_casual_unit", t."pro_rata_casual_period", t."au_salary_sacrifice_amount", t."au_salary_sacrifice_frequency", t."au_voluntary_super_amount" from stash."employment" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(),
                ),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                incomeEmployersQuery(db, user, {
                    from,
                    to,
                    active: false,
                    signal: queryTimeout(),
                }),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                incomeRentalsQuery(db, user, {
                    from,
                    to,
                    active: true,
                    signal: queryTimeout(),
                }),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                queryResult<
                    Pick<
                        Tables<"income_rule">,
                        | "id"
                        | "name"
                        | "provider"
                        | "field"
                        | "metadata_key"
                        | "match"
                        | "pattern"
                        | "connection_id"
                        | "account_id"
                        | "target_type"
                        | "target_id"
                        | "enabled"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."income_rule" t  where t."user" = ${user} and t."deleted_at" is null) as count from (select t."id", t."name", t."provider", t."field", t."metadata_key", t."match", t."pattern", t."connection_id", t."account_id", t."target_type", t."target_id", t."enabled" from stash."income_rule" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(),
                ),
            page,
            limit,
            MAX_INCOME_RULES,
        ),
        incomePage(
            (from, to) =>
                incomeAccountsQuery(db, user, {
                    from,
                    to,
                    active: true,
                    signal: queryTimeout(),
                }),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                incomePropertiesQuery(db, user, {
                    from,
                    to,
                    active: true,
                    signal: queryTimeout(),
                }),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                queryResult<
                    Pick<
                        Tables<"stripe_connection">,
                        | "id"
                        | "remote_id"
                        | "name"
                        | "livemode"
                        | "disabled_at"
                        | "last_success_at"
                        | "last_error_code"
                        | "failure_count"
                        | "next_sync_at"
                        | "lease_until"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data, (select count(*)::integer from stash."stripe_connection" t  where t."user" = ${user}) as count from (select t."id", t."remote_id", t."name", t."livemode", t."disabled_at", t."last_success_at", t."last_error_code", t."failure_count", t."next_sync_at", t."lease_until" from stash."stripe_connection" t  where t."user" = ${user} order by t."id" desc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(),
                ),
            page,
            limit,
        ),
        queryRecordResult<
            Pick<
                Tables<"user_preferences">,
                "start_of_week" | "is_stripe_integration_enabled"
            >
        >(
            db,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."start_of_week", t."is_stripe_integration_enabled" from stash."user_preferences" t  where t."user" = ${user} limit ${2} offset ${0}) q`,
            queryTimeout(),
        ).then(queryData),
        queryResult<Pick<Tables<"user_preferences">, "user">>(
            db,
            sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."user" from stash."user_preferences" t  where t."user" = ${user} and t."stripe_api_key" is not null and t."stripe_api_key" <> ${""} limit ${1} offset ${0}) q`,
            queryTimeout(),
        ).then(queryData),
        getInstanceConfig(),
    ]);

    // Load off-page targets and Stripe scopes so existing rules can still be displayed
    const jobIds = rules.rows
        .filter((r) => r.target_type === "employment")
        .map((r) => r.target_id);
    const rentalIds = rules.rows
        .filter((r) => r.target_type === "rental")
        .map((r) => r.target_id);
    const [extraJobs, extraRentals, extraStripe] = await Promise.all([
        incomeReferences(
            jobIds.filter((id) => !jobs.rows.some((row) => row.id === id)),
            (ids) =>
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
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."employer", t."type", t."status", t."start_date", t."resign_date", t."end_date", t."annual_salary", t."net_pay", t."next_pay_date", t."pay_currency", t."pay_frequency", t."pay_day_of_week", t."pay_day_of_month", t."pay_day_of_month_2", t."annual_bonus_amount", t."annual_bonus_percent", t."annual_bonus_pay_frequency", t."au_super_percent", t."au_tax_no_taxfree_threshold", t."linked_pay_account", t."pro_rata_casual_hours", t."pro_rata_casual_unit", t."pro_rata_casual_period", t."au_salary_sacrifice_amount", t."au_salary_sacrifice_frequency", t."au_voluntary_super_amount" from stash."employment" t  where t."user" = ${user} and t."id" = any(${sql.param(ids)}) limit ${10001} offset ${0}) q`,
                    queryTimeout(),
                ),
        ),
        incomeReferences(
            rentalIds.filter(
                (id) => !rentals.rows.some((row) => row.id === id),
            ),
            (ids) =>
                incomeRentalsQuery(db, user, { ids, signal: queryTimeout() }),
        ),
        incomeReferences(
            rules.rows
                .filter((r) => r.provider === "stripe")
                .flatMap((r) => [r.connection_id, r.account_id])
                .filter((id) => !stripe.rows.some((row) => row.id === id)),
            (ids) =>
                queryResult<
                    Pick<
                        Tables<"stripe_connection">,
                        | "id"
                        | "remote_id"
                        | "name"
                        | "livemode"
                        | "disabled_at"
                        | "last_success_at"
                        | "last_error_code"
                        | "failure_count"
                        | "next_sync_at"
                        | "lease_until"
                    >
                >(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."remote_id", t."name", t."livemode", t."disabled_at", t."last_success_at", t."last_error_code", t."failure_count", t."next_sync_at", t."lease_until" from stash."stripe_connection" t  where t."user" = ${user} and t."id" = any(${sql.param(ids)}) limit ${10001} offset ${0}) q`,
                    queryTimeout(),
                ),
        ),
    ]);

    const selectedJobs = unique([...jobs.rows, ...extraJobs]);
    const selectedRentals = unique([...rentals.rows, ...extraRentals]);
    const selectedStripe = unique([...stripe.rows, ...extraStripe]);
    const accountIds = [
        ...selectedJobs.map((r) => r.linked_pay_account),
        ...selectedRentals.map((r) => r.linked_account),
        ...rules.rows
            .filter((r) => r.provider === "bank")
            .map((r) => r.account_id),
    ];

    // Preserve employer and bank account choices already selected by the loaded records
    const [extraCompanies, extraAccounts] = await Promise.all([
        employerReferences(
            db,
            user,
            selectedJobs
                .map((r) => r.employer)
                .filter((id) => !companies.rows.some((row) => row.id === id)),
        ),
        incomeReferences(
            accountIds.filter(
                (id) => !accounts.rows.some((row) => row.id === id),
            ),
            (ids) =>
                incomeAccountsQuery(db, user, { ids, signal: queryTimeout() }),
        ),
    ]);

    const employerDtos = unique([...companies.rows, ...extraCompanies]).map(
        employerDto,
    );
    const employmentDtos = selectedJobs.map((row) =>
        employmentDto(row, employerDtos),
    );
    const rentalDtos = selectedRentals.map((row) =>
        rentalDto(row, row.property.name ?? "Property"),
    );
    const ruleDtos = rules.rows.map((row) => ruleDto(row, selectedStripe));

    return {
        employments: employmentDtos.filter((row) =>
            jobs.rows.some((job) => job.id === row.id),
        ),
        employers: companies.rows.map(employerDto),
        rentals: rentalDtos.filter((row) =>
            rentals.rows.some((rental) => rental.id === row.id),
        ),
        rules: ruleDtos,
        accounts: accounts.rows.map(accountDto),
        properties: properties.rows.map(propertyDto),
        stripeConnections: stripe.rows.map(stripeDto),
        preferences: {
            startOfWeek: pref?.start_of_week ?? 0,
            stripeAvailable: config.is_stripe_api_enabled,
            stripeEnabled:
                config.is_stripe_api_enabled &&
                (pref?.is_stripe_integration_enabled ?? false),
            stripeHasKey: !!key?.length,
        },
        pagination: {
            employments: jobs.pagination,
            employers: companies.pagination,
            rentals: rentals.pagination,
            rules: rules.pagination,
            accounts: accounts.pagination,
            properties: properties.pagination,
            stripeConnections: stripe.pagination,
        },
        references: {
            employments: byId(
                employmentDtos.filter((row) => jobIds.includes(row.id)),
            ),
            rentals: byId(
                rentalDtos.filter((row) => rentalIds.includes(row.id)),
            ),
            employers: unique(
                employmentDtos.flatMap((row) =>
                    row.employer ? [row.employer] : [],
                ),
            ),
            accounts: byId(
                unique([...accounts.rows, ...extraAccounts])
                    .filter((row) => accountIds.includes(row.id))
                    .map(accountDto),
            ),
            properties: byId(
                unique(selectedRentals.map((row) => row.property)).map(
                    propertyDto,
                ),
            ),
            stripeConnections: byId(
                selectedStripe
                    .filter((row) =>
                        rules.rows.some(
                            (rule) =>
                                rule.provider === "stripe" &&
                                (rule.connection_id === row.id ||
                                    rule.account_id === row.id),
                        ),
                    )
                    .map(stripeDto),
            ),
        },
    };
};
