import "server-only";
import { collectRows, queryTimeout } from "../query";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import { employerDto } from "./dto";
import { RULE_COLUMNS } from "./projections";
import { employerReferences, incomeReferences } from "./queries";
import { incomeStateQuerySchema } from "./schemas";
import { readIncomePage } from "./state";
import type { IncomeState } from "./types";

export {
    employerDto,
    employmentDto,
    rentalDto,
    ruleDto,
    stripeDto,
} from "./dto";

/** Matching retains archived destinations, but needs no editor choices or financial schedules. */
export async function incomeContext(
    db: SupabaseClient,
    user: string,
    signal?: AbortSignal,
) {
    const [employments, rentals, rules] = await Promise.all([
        collectRows((from, to) =>
            db
                .from("employment")
                .select("id,employer,pay_currency,linked_pay_account")
                .eq("user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows((from, to) =>
            db
                .from("rental_income")
                .select(
                    "id,name,currency,linked_account,property_id,start_date,end_date,payment_start_date,property!rental_income_property_id_fkey!inner(name)",
                )
                .eq("user", user)
                .eq("property.user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout(signal)),
        ),
        collectRows(
            (from, to) =>
                db
                    .from("income_rule")
                    .select(RULE_COLUMNS)
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout(signal)),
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
                db
                    .from("stripe_connection")
                    .select("id")
                    .eq("user", user)
                    .in("id", ids)
                    .abortSignal(queryTimeout(signal)),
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
    suppliedDb?: SupabaseClient,
): Promise<IncomeState> {
    ({ page, limit } = incomeStateQuerySchema.parse({ page, limit }));
    return readIncomePage(
        suppliedDb ?? (await createSupabaseServiceClient()),
        user,
        page,
        limit,
    );
}
