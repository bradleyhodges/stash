import "server-only";

import type {
    Employer,
    Employment,
    IncomeRule,
    IncomeState,
    RentalIncome,
    StripeConnection,
} from "@repo/shared/income/types";
import { recordHref, recordLink } from "@repo/shared/records/links";
import { DomainError } from "../query";
import { accountDisplayName } from "../wealth/account-name";
import type {
    AccountRow,
    EmployerRow,
    EmploymentRow,
    PropertyRow,
    RentalRow,
    RuleRow,
    StripeRow,
} from "./projections";
/** Shape employer references with the public business identifiers. */
export const employerDto = (r: EmployerRow): Employer => ({
    id: r.id,
    href: recordHref("employer", r.id),
    legalName: r.legal_name ?? "Employer",
    abn: r.au_abn,
    domain: r.domain,
    shared: r.user === null,
});
/** Shape employment details with the authorized employer reference and pay schedule. */
export const employmentDto = (
    r: EmploymentRow,
    employers: Employer[],
): Employment => {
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
};

/** Shape a rental record with its payment terms and property display name. */
export const rentalDto = (r: RentalRow, propertyName: string): RentalIncome => {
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
        paymentStartDate: r.payment_start_date ?? undefined,
        linkedAccountId: r.linked_account,
        paymentProvider:
            r.payment_provider === "stripe" || r.payment_provider === "bank"
                ? r.payment_provider
                : undefined,
    };
};

/** Map a stored rule to the public target and resolve legacy Stripe scopes. */
export const ruleDto = (
    r: RuleRow,
    stripe: Pick<StripeRow, "id">[] = [],
): IncomeRule => {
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
};

/** Expose connection health and scheduling without the stored Stripe key. */
export const stripeDto = (r: StripeRow): StripeConnection => {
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
};

/** Shape an account choice with its institution and display name. */
export const accountDto = (
    row: AccountRow,
): IncomeState["accounts"][number] => {
    return {
        id: row.id,
        href: recordHref("account", row.id),
        connectionId: row.user_redbark_id,
        name: accountDisplayName(row),
        institutionName: row.institution_name,
        institutionLogo: row.institution_logo,
        currency: (row.currency ?? "UNKNOWN").toUpperCase(),
    };
};

/** Shape a property choice with its display name and currency. */
export const propertyDto = (
    row: PropertyRow,
): IncomeState["properties"][number] => {
    return {
        id: row.id,
        href: recordHref("property", row.id),
        name: row.name ?? "Property",
        currency: row.currency,
    };
};
