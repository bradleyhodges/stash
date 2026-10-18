import "server-only";
import {
    collectRows,
    DomainError,
    pageRows,
    queryData,
    queryTimeout,
} from "../query";
import { recordHref, recordLink } from "../records/links";
import { createSupabaseServiceClient, type SupabaseClient } from "../server";
import type { Tables } from "../types/supabase";
import { accountDisplayName } from "../wealth/account-name";
import { incomeStateQuerySchema } from "./schemas";
import type {
    Employer,
    Employment,
    IncomeRule,
    IncomeState,
    RentalIncome,
    StripeConnection,
} from "./types";

const byId = <T extends { id: string }>(rows: T[]) =>
    [...rows].sort((a, b) => a.id.localeCompare(b.id, "en-US"));
const unique = <T extends { id: string }>(rows: T[]) => [
    ...new Map(rows.map((row) => [row.id, row])).values(),
];
export const employerDto = (r: Tables<"employer">): Employer => ({
    id: r.id,
    href: recordHref("employer", r.id),
    legalName: r.legal_name ?? "Employer",
    abn: r.au_abn,
    domain: r.domain,
    shared: r.user === null,
});
export function employmentDto(
    r: Tables<"employment">,
    employers: Employer[],
): Employment {
    const employer = employers.find((e) => e.id === r.employer) ?? null;
    return {
        id: r.id,
        href: recordHref("employment", r.id),
        links: {
            account: r.linked_pay_account
                ? recordLink("account", r.linked_pay_account)
                : null,
            employer: employer ? recordLink("employer", employer.id) : null,
        },
        employerId: r.employer,
        employerName: employer?.legalName ?? null,
        employer,
        type: r.type,
        status: r.status,
        startDate: r.start_date,
        resignDate: r.resign_date,
        endDate: r.end_date,
        annualSalary: r.annual_salary,
        netPay: r.net_pay,
        nextPayDate: r.next_pay_date,
        currency: r.pay_currency.toUpperCase(),
        payFrequency: r.pay_frequency,
        payDayOfWeek: r.pay_day_of_week,
        payDayOfMonth: r.pay_day_of_month,
        secondPayDayOfMonth: r.pay_day_of_month_2,
        annualBonusAmount: r.annual_bonus_amount,
        annualBonusPercent: r.annual_bonus_percent,
        bonusFrequency: r.annual_bonus_pay_frequency,
        superPercent: r.au_super_percent,
        claimTaxFreeThreshold: !r.au_tax_no_taxfree_threshold,
        linkedAccountId: r.linked_pay_account,
        proRataCasualHours: r.pro_rata_casual_hours,
        proRataCasualUnit:
            r.pro_rata_casual_unit as Employment["proRataCasualUnit"],
        proRataCasualPeriod:
            r.pro_rata_casual_period as Employment["proRataCasualPeriod"],
        salarySacrificeAmount: r.au_salary_sacrifice_amount,
        salarySacrificeFrequency: r.au_salary_sacrifice_frequency,
        voluntarySuperAmount: r.au_voluntary_super_amount,
    };
}
export function rentalDto(
    r: Tables<"rental_income">,
    propertyName: string,
): RentalIncome {
    return {
        id: r.id,
        href: recordHref("rental", r.id),
        links: {
            account: r.linked_account
                ? recordLink("account", r.linked_account)
                : null,
            property: recordLink("property", r.property_id),
        },
        name: r.name,
        propertyId: r.property_id,
        propertyName,
        amount: r.amount,
        currency: r.currency,
        frequency: r.frequency as RentalIncome["frequency"],
        startDate: r.start_date,
        endDate: r.end_date,
        nextDue: r.next_due,
        linkedAccountId: r.linked_account,
    };
}
export function ruleDto(
    r: Tables<"income_rule">,
    stripe: Tables<"stripe_connection">[] = [],
): IncomeRule {
    if (!["employment", "rental", "transfer"].includes(r.target_type))
        throw new DomainError("Income target is invalid", 503);
    const connections =
        r.provider === "stripe"
            ? stripe.filter((c) =>
                  r.connection_id
                      ? c.id === r.connection_id
                      : c.id === r.account_id,
              )
            : [];
    const connection = connections.length === 1 ? connections[0] : undefined;
    return {
        id: r.id,
        links: {
            account:
                r.provider === "bank" && r.account_id
                    ? recordLink("account", r.account_id)
                    : null,
            stripe: connection ? recordLink("stripe", connection.id) : null,
            stripeConnections: connections.map((c) =>
                recordLink("stripe", c.id),
            ),
            target:
                (r.target_type === "employment" ||
                    r.target_type === "rental") &&
                r.target_id
                    ? recordLink(r.target_type, r.target_id)
                    : null,
        },
        name: r.name,
        provider: r.provider as IncomeRule["provider"],
        field: r.field as IncomeRule["field"],
        metadataKey: r.metadata_key,
        match: r.match as IncomeRule["match"],
        pattern: r.pattern,
        connectionId: r.connection_id,
        accountId: r.account_id,
        target:
            r.target_type === "transfer"
                ? { type: "transfer" }
                : {
                      type: r.target_type as "employment" | "rental",
                      id: r.target_id ?? "",
                  },
        enabled: r.enabled,
    };
}
export function stripeDto(r: Tables<"stripe_connection">): StripeConnection {
    return {
        id: r.id,
        href: recordHref("stripe", r.id),
        remoteId: r.remote_id,
        name: r.name,
        livemode: r.livemode,
        disabledAt: r.disabled_at,
        lastSuccessAt: r.last_success_at,
        lastErrorCode: r.last_error_code,
        failureCount: r.failure_count,
        nextSyncAt: r.next_sync_at,
        syncing:
            r.lease_until !== null && Date.parse(r.lease_until) > Date.now(),
    };
}
/** Bounded configuration context includes archived destinations so historical receipts remain attributable. */
export async function incomeContext(db: SupabaseClient, user: string) {
    const [
        employments,
        privateEmployers,
        rentals,
        properties,
        rules,
        accounts,
        stripe,
    ] = await Promise.all([
        collectRows((from, to) =>
            db
                .from("employment")
                .select("*")
                .eq("user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        ),
        collectRows((from, to) =>
            db
                .from("employer")
                .select("*")
                .eq("user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        ),
        collectRows((from, to) =>
            db
                .from("rental_income")
                .select("*")
                .eq("user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        ),
        collectRows((from, to) =>
            db
                .from("property")
                .select("id,name,currency,deleted_at")
                .eq("user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        ),
        collectRows(
            (from, to) =>
                db
                    .from("income_rule")
                    .select("*")
                    .eq("user", user)
                    .is("deleted_at", null)
                    .order("id")
                    .range(from, to)
                    .abortSignal(queryTimeout()),
            200,
        ),
        collectRows((from, to) =>
            db
                .from("redbark_account")
                .select(
                    "id,name,nickname,currency,institution_name,institution_logo,user_redbark_id,deleted_at,user_redbark!redbark_account_owner_fkey!inner(user)",
                )
                .eq("user", user)
                .eq("user_redbark.user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        ),
        collectRows((from, to) =>
            db
                .from("stripe_connection")
                .select("*")
                .eq("user", user)
                .order("id")
                .range(from, to)
                .abortSignal(queryTimeout()),
        ),
    ]);
    const ids = [
        ...new Set(
            employments.flatMap((e) => (e.employer ? [e.employer] : [])),
        ),
    ];
    const sharedEmployers: Tables<"employer">[] = [];
    for (let i = 0; i < ids.length; i += 50)
        sharedEmployers.push(
            ...(queryData(
                await db
                    .from("employer")
                    .select("*")
                    .is("user", null)
                    .in("id", ids.slice(i, i + 50))
                    .abortSignal(queryTimeout()),
            ) ?? []),
        );
    const employers = unique([...privateEmployers, ...sharedEmployers]);
    const employerDtos = employers.map(employerDto);
    return {
        employments,
        employers,
        rentals,
        properties,
        rules,
        accounts,
        stripe,
        employmentDtos: employments.map((e) => employmentDto(e, employerDtos)),
        rentalDtos: rentals
            .filter((r) => properties.some((p) => p.id === r.property_id))
            .map((r) =>
                rentalDto(
                    r,
                    properties.find((p) => p.id === r.property_id)?.name ??
                        "Property",
                ),
            ),
    };
}
/** Income settings and selected references are shaped here, never by database DTO views. */
export async function readIncomeState(
    user: string,
    page = 1,
    limit = 100,
): Promise<IncomeState> {
    ({ page, limit } = incomeStateQuerySchema.parse({ page, limit }));
    const db = await createSupabaseServiceClient();
    const [c, pref, key] = await Promise.all([
        incomeContext(db, user),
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
    const activeEmploymentIds = new Set(
        c.employments.filter((e) => !e.deleted_at).map((e) => e.id),
    );
    const activeEmployerIds = new Set(
        c.employments.filter((e) => !e.deleted_at).map((e) => e.employer),
    );
    const allAccounts = c.accounts.map((a) => ({
        id: a.id,
        href: recordHref("account", a.id),
        connectionId: a.user_redbark_id,
        name: accountDisplayName(a),
        institutionName: a.institution_name,
        institutionLogo: a.institution_logo,
        currency: (a.currency ?? "UNKNOWN").toUpperCase(),
    }));
    const allProperties = c.properties.map((p) => ({
        id: p.id,
        href: recordHref("property", p.id),
        name: p.name ?? "Property",
        currency: p.currency,
    }));
    const allStripe = c.stripe.map(stripeDto);
    const lists = {
        employments: c.employmentDtos.filter((e) =>
            activeEmploymentIds.has(e.id),
        ),
        employers: c.employers
            .filter(
                (e) =>
                    !e.deleted_at &&
                    (e.user !== null || activeEmployerIds.has(e.id)),
            )
            .map(employerDto),
        rentals: c.rentalDtos.filter(
            (r) => !c.rentals.find((row) => row.id === r.id)?.deleted_at,
        ),
        rules: c.rules.map((r) => ruleDto(r, c.stripe)),
        accounts: allAccounts.filter(
            (a) => !c.accounts.find((row) => row.id === a.id)?.deleted_at,
        ),
        properties: allProperties.filter(
            (p) => !c.properties.find((row) => row.id === p.id)?.deleted_at,
        ),
        stripeConnections: allStripe,
    };
    const pages = {
        employments: pageRows(byId(lists.employments).reverse(), page, limit),
        employers: pageRows(byId(lists.employers).reverse(), page, limit),
        rentals: pageRows(byId(lists.rentals).reverse(), page, limit),
        rules: pageRows(byId(lists.rules).reverse(), page, limit),
        accounts: pageRows(byId(lists.accounts).reverse(), page, limit),
        properties: pageRows(byId(lists.properties).reverse(), page, limit),
        stripeConnections: pageRows(
            byId(lists.stripeConnections).reverse(),
            page,
            limit,
        ),
    };
    const rules = pages.rules.rows;
    const referenceJobs = byId(
        c.employmentDtos.filter((e) =>
            rules.some(
                (r) => r.target.type === "employment" && r.target.id === e.id,
            ),
        ),
    );
    const referenceRentals = byId(
        c.rentalDtos.filter((e) =>
            rules.some(
                (r) => r.target.type === "rental" && r.target.id === e.id,
            ),
        ),
    );
    const jobs = [...pages.employments.rows, ...referenceJobs],
        rentals = [...pages.rentals.rows, ...referenceRentals];
    return {
        employments: pages.employments.rows,
        employers: pages.employers.rows,
        rentals: pages.rentals.rows,
        rules,
        accounts: pages.accounts.rows,
        properties: pages.properties.rows,
        stripeConnections: pages.stripeConnections.rows,
        pagination: {
            employments: pages.employments.pagination,
            employers: pages.employers.pagination,
            rentals: pages.rentals.pagination,
            rules: pages.rules.pagination,
            accounts: pages.accounts.pagination,
            properties: pages.properties.pagination,
            stripeConnections: pages.stripeConnections.pagination,
        },
        preferences: {
            startOfWeek: pref?.start_of_week ?? 0,
            stripeEnabled: pref?.is_stripe_integration_enabled ?? false,
            stripeHasKey: !!key?.length,
        },
        references: {
            employments: referenceJobs,
            rentals: referenceRentals,
            employers: unique(
                jobs.flatMap((e) => (e.employer ? [e.employer] : [])),
            ),
            accounts: byId(
                allAccounts.filter(
                    (a) =>
                        [...jobs, ...rentals].some(
                            (e) => e.linkedAccountId === a.id,
                        ) ||
                        rules.some(
                            (r) =>
                                r.provider === "bank" && r.accountId === a.id,
                        ),
                ),
            ),
            properties: byId(
                allProperties.filter((p) =>
                    rentals.some((r) => r.propertyId === p.id),
                ),
            ),
            stripeConnections: byId(
                allStripe.filter((c) =>
                    rules.some(
                        (r) =>
                            r.provider === "stripe" &&
                            (r.connectionId === c.id || r.accountId === c.id),
                    ),
                ),
            ),
        },
    };
}
