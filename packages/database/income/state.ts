import "server-only";
import { queryData, queryTimeout } from "../query";
import type { SupabaseClient } from "../server";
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
    EMPLOYMENT_COLUMNS,
    RULE_COLUMNS,
    STRIPE_COLUMNS,
} from "./projections";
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
import type { IncomeState } from "./types";

/** Page configuration in PostgreSQL and fetch only selected destinations outside those pages. */
export async function readIncomePage(
    db: SupabaseClient,
    user: string,
    page: number,
    limit: number,
): Promise<IncomeState> {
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
    ] = await Promise.all([
        incomePage(
            (from, to) =>
                db
                    .from("employment")
                    .select(EMPLOYMENT_COLUMNS, { count: "exact" })
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                incomeEmployersQuery(db, user)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                incomeRentalsQuery(db, user)
                    .is("deleted_at", null)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                db
                    .from("income_rule")
                    .select(RULE_COLUMNS, { count: "exact" })
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
            200,
        ),
        incomePage(
            (from, to) =>
                incomeAccountsQuery(db, user)
                    .is("deleted_at", null)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                incomePropertiesQuery(db, user)
                    .is("deleted_at", null)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        incomePage(
            (from, to) =>
                db
                    .from("stripe_connection")
                    .select(STRIPE_COLUMNS, { count: "exact" })
                    .eq("user", user)
                    .order("id", { ascending: false })
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            page,
            limit,
        ),
        db
            .from("user_preferences")
            .select("start_of_week,is_stripe_integration_enabled")
            .eq("user", user)
            .abortSignal(queryTimeout())
            .maybeSingle()
            .then(queryData),
        db
            .from("user_preferences")
            .select("user")
            .eq("user", user)
            .not("stripe_api_key", "is", null)
            .neq("stripe_api_key", "")
            .limit(1)
            .abortSignal(queryTimeout())
            .then(queryData),
    ]);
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
                db
                    .from("employment")
                    .select(EMPLOYMENT_COLUMNS)
                    .eq("user", user)
                    .in("id", ids)
                    .abortSignal(queryTimeout()),
        ),
        incomeReferences(
            rentalIds.filter(
                (id) => !rentals.rows.some((row) => row.id === id),
            ),
            (ids) =>
                incomeRentalsQuery(db, user)
                    .in("id", ids)
                    .abortSignal(queryTimeout()),
        ),
        incomeReferences(
            rules.rows
                .filter((r) => r.provider === "stripe")
                .flatMap((r) => [r.connection_id, r.account_id])
                .filter((id) => !stripe.rows.some((row) => row.id === id)),
            (ids) =>
                db
                    .from("stripe_connection")
                    .select(STRIPE_COLUMNS)
                    .eq("user", user)
                    .in("id", ids)
                    .abortSignal(queryTimeout()),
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
                incomeAccountsQuery(db, user)
                    .in("id", ids)
                    .abortSignal(queryTimeout()),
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
            stripeEnabled: pref?.is_stripe_integration_enabled ?? false,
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
}
