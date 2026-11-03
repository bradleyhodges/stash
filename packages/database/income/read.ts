import "server-only";

import { incomeStateQuerySchema } from "@repo/shared/income/schemas";
import type { IncomeState } from "@repo/shared/income/types";
import { queryResult, sql } from "../drizzle/query";
import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { employerDto } from "./dto";
import { employerReferences, incomeReferences } from "./queries";
import { readIncomePage } from "./state";

export {
    employerDto,
    employmentDto,
    rentalDto,
    ruleDto,
    stripeDto,
} from "./dto";

/** Matching retains archived destinations, but needs no editor choices or financial schedules. */
export async function incomeContext(
    db: DatabaseClient,
    user: string,
    signal?: AbortSignal,
) {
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
                    sql`select coalesce(json_agg(q), '[]'::json) as data from (select t."id", t."name", t."provider", t."field", t."metadata_key", t."match", t."pattern", t."connection_id", t."account_id", t."target_type", t."target_id", t."enabled" from stash."income_rule" t  where t."user" = ${user} and t."deleted_at" is null order by t."id" asc limit ${to - from + 1} offset ${from}) q`,
                    queryTimeout(signal),
                ),
            200,
        ),
    ]);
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
}

/** Income settings and selected references are shaped here, never by database DTO views. */
export async function readIncomeState(
    user: string,
    page = 1,
    limit = 100,
    suppliedDb?: DatabaseClient,
): Promise<IncomeState> {
    ({ page, limit } = incomeStateQuerySchema.parse({ page, limit }));

    return readIncomePage(
        suppliedDb ?? (await createDatabaseClient()),
        user,
        page,
        limit,
    );
}
