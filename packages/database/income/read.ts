import "server-only";

import { incomeStateQuerySchema } from "@repo/shared/income/schemas";
import type { Employer, IncomeState } from "@repo/shared/income/types";
import { queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { employerDto } from "./dto";
import type { RuleRow } from "./projections";
import { employerReferences, incomeReferences } from "./queries";
import { readIncomePage } from "./state";

export {
    employerDto,
    employmentDto,
    rentalDto,
    ruleDto,
    stripeDto,
} from "./dto";

const DEFAULT_INCOME_PAGE = 1;
const DEFAULT_INCOME_LIMIT = 100;
const INCOME_RULE_BATCH_SIZE = 200;

type IncomeMatchingContext = {
    rules: RuleRow[];
    stripe: Pick<Tables<"stripe_connection">, "id">[];
    employmentDtos: {
        id: string;
        employerId: string | null;
        employer: Employer | null;
        employerName: string | null;
        currency: string;
        linkedAccountId: string | null;
    }[];
    rentalDtos: {
        id: string;
        name: string;
        propertyId: string;
        propertyName: string;
        currency: string;
        linkedAccountId: string | null;
        matchFrom?: string | undefined;
        matchThrough?: string | undefined;
    }[];
};

/** Validate pagination and read the income settings view and its selected references. */
export const readIncomeState = async (
    user: string,
    page = DEFAULT_INCOME_PAGE,
    limit = DEFAULT_INCOME_LIMIT,
    suppliedDb?: DatabaseClient,
): Promise<IncomeState> => {
    ({ page, limit } = incomeStateQuerySchema.parse({ page, limit }));

    return readIncomePage(
        suppliedDb ?? (await createDatabaseClient()),
        user,
        page,
        limit,
    );
};

/** Load rules and their destinations, including archived records needed for matching. */
export const incomeContext = async (
    db: DatabaseClient,
    user: string,
    signal?: AbortSignal,
): Promise<IncomeMatchingContext> => {
    const [employments, rentals, rules] = await Promise.all([
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"employment">,
                    "id" | "employer" | "pay_currency" | "linked_pay_account"
                >
            >(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."employer", t."pay_currency", t."linked_pay_account" from stash."employment" t  where t."user" = ${user} order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows((from, to) =>
            queryResult<
                Pick<
                    Tables<"rental_income">,
                    | "id"
                    | "name"
                    | "currency"
                    | "linked_account"
                    | "property_id"
                    | "start_date"
                    | "end_date"
                    | "payment_start_date"
                > & { property: Pick<Tables<"property">, "name"> }
            >(
                db,
                sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."currency", t."linked_account", t."property_id", t."start_date", t."end_date", t."payment_start_date", case when "property".id is null then null else (select row_to_json(j) from (select "property"."name") j) end as "property" from stash."rental_income" t join stash."property" "property" on t.property_id = property.id where t."user" = ${user} and "property"."user" = ${user} order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                queryTimeout(signal),
            ),
        ),
        collectRows(
            (from, to) =>
                queryResult<RuleRow>(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."provider", t."field", t."metadata_key", t."match", t."pattern", t."connection_id", t."account_id", t."target_type", t."target_id", t."enabled" from stash."income_rule" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(signal),
                ),
            INCOME_RULE_BATCH_SIZE,
        ),
    ]);

    // Resolve names and legacy Stripe targets only for records used by matching
    const [employers, stripe] = await Promise.all([
        employerReferences(
            db,
            user,
            employments.map((row) => row.employer),
            signal,
        ),
        incomeReferences(
            rules
                .filter((row) => row.provider === "stripe")
                .map((row) => row.connection_id ?? row.account_id),
            (ids) =>
                queryResult<Pick<Tables<"stripe_connection">, "id">>(
                    db,
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id" from stash."stripe_connection" t  where t."user" = ${user} and t."id" = any(${sql.param(ids)}) limit ${10001} offset ${0}) q`,
                    queryTimeout(signal),
                ),
        ),
    ]);

    const companies = new Map(
        employers.map((row) => [row.id, employerDto(row)]),
    );

    return {
        rules,
        stripe,
        employmentDtos: employments.map((row) => ({
            id: row.id,
            employerId: row.employer,
            employer: row.employer
                ? (companies.get(row.employer) ?? null)
                : null,
            employerName: row.employer
                ? (companies.get(row.employer)?.legalName ?? null)
                : null,
            currency: row.pay_currency.toUpperCase(),
            linkedAccountId: row.linked_pay_account,
        })),
        rentalDtos: rentals.map((row) => ({
            id: row.id,
            name: row.name,
            propertyId: row.property_id,
            propertyName: row.property.name ?? "Property",
            currency: row.currency,
            linkedAccountId: row.linked_account,
            ...(row.start_date
                ? { matchFrom: row.payment_start_date ?? row.start_date }
                : {}),
            ...(row.end_date ? { matchThrough: row.end_date } : {}),
        })),
    };
};
