import type {
    BudgetPlan,
    PlanEntry,
    PlanFrequency,
    PlanSchedule,
} from "@repo/shared/budget/types";
import type { Employment, RentalIncome } from "@repo/shared/income/types";
import { recordHref, recordLink } from "@repo/shared/records/links";
import type { Budget, Liability } from "@repo/shared/wealth/types";
import { type LoanPayoffDetails, loanPayoffDetails } from "./loan-payoff";
import { ANNUAL_PAYMENTS, recurringSchedule } from "./schedule";

const EMPLOYMENT_PAY_FREQUENCIES = {
    w: "week",
    "2w": "fortnight",
    "4w": "four-weeks",
    m: "month",
    "2m": "two-months",
    x2m: "twice-monthly",
} as const;

export interface PlanInputs {
    budgets: Budget[];
    employments: Employment[];
    rentals: RentalIncome[];
    liabilities: (Liability & {
        paymentFrequencyKnown?: boolean;
        payoff?: LoanPayoffDetails;
    })[];
}

const round = (amount: number): number =>
    Math.round((amount + Number.EPSILON) * 100) / 100;

/** Derives a pay schedule from the explicitly recorded phase and payday fields. */
const paySchedule = (
    job: Employment,
    frequency: PlanFrequency,
): PlanSchedule | null => {
    if (frequency === "twice-monthly") {
        if (!job.payDayOfMonth || !job.secondPayDayOfMonth) return null;

        return {
            kind: "monthly",
            anchor: job.startDate,
            months: 1,
            days: [job.payDayOfMonth, job.secondPayDayOfMonth],
        };
    }
    if (job.nextPayDate) return recurringSchedule(job.nextPayDate, frequency);
    if (frequency === "month" && job.payDayOfMonth)
        return {
            kind: "monthly",
            anchor: job.startDate,
            months: 1,
            days: [job.payDayOfMonth],
        };
    if (frequency === "week" && job.payDayOfWeek !== null) {
        const start = new Date(`${job.startDate}T00:00:00Z`);
        const mondayZero = (start.getUTCDay() + 6) % 7;
        start.setUTCDate(
            start.getUTCDate() + ((job.payDayOfWeek - mondayZero + 7) % 7),
        );

        return recurringSchedule(start.toISOString().slice(0, 10), frequency);
    }

    return null;
};

/** Retain each source once; calculate totals in one currency without converting other entries. */
export const composeBudgetPlan = (
    inputs: PlanInputs,
    asOf: string,
    currency: string = "AUD",
): BudgetPlan => {
    const entries: PlanEntry[] = [];

    /** Adds navigation links, an annualised monthly amount and lifecycle state. */
    const add = (entry: Omit<PlanEntry, "monthlyAmount" | "active">): number =>
        entries.push({
            ...entry,
            href: recordHref(entry.source, entry.sourceId),
            links: {
                ...entry.links,
                source: recordLink(entry.source, entry.sourceId),
            },
            monthlyAmount:
                entry.amount === null
                    ? null
                    : (entry.amount * ANNUAL_PAYMENTS[entry.frequency]) / 12,
            active:
                (!entry.startDate || entry.startDate <= asOf) &&
                (!entry.endDate || entry.endDate >= asOf),
        });

    for (const budget of inputs.budgets)
        add({
            id: `budget:${budget.id}`,
            sourceId: budget.id,
            source: "budget",
            name: budget.name,
            detail:
                budget.direction === "income"
                    ? "Other income · managed in Budget"
                    : "Managed in Budget",
            href: recordHref("budget", budget.id),
            direction: budget.direction,
            currency: budget.currency,
            amount: budget.amount,
            frequency: budget.frequency,
            // Keep sinking funds in the average even before the next scheduled bill
            startDate: null,
            endDate: null,
            schedule: {
                ...recurringSchedule(budget.nextDue, budget.frequency),
                additionalDates: budget.additionalDates,
                excludedDates: budget.excludedDates,
            },
            issue: null,
            budget: { ...budget, href: recordHref("budget", budget.id) },
        });
    for (const job of inputs.employments) {
        // Exclude ongoing income from ended roles that lack an end date
        if (["terminated", "resigned"].includes(job.status) && !job.endDate)
            continue;
        const frequency = EMPLOYMENT_PAY_FREQUENCIES[job.payFrequency];
        const uncertain = job.status === "long_leave" || job.status === "other";
        add({
            id: `employment:${job.id}`,
            sourceId: job.id,
            source: "employment",
            name: job.employerName ?? "Employment",
            detail: "Take-home pay · after tax and deductions",
            href: recordHref("employment", job.id),
            links: {
                source: recordLink("employment", job.id),
                account: job.links?.account ?? null,
                employer: job.links?.employer ?? null,
            },
            direction: "income",
            currency: job.currency,
            amount: uncertain ? null : job.netPay,
            frequency,
            startDate: job.startDate,
            endDate: job.endDate,
            schedule: paySchedule(job, frequency),
            issue: uncertain
                ? "Review the employment status and take-home pay before including this income."
                : job.netPay === null
                  ? "Add take-home pay in Employment. Gross salary is not spendable income."
                  : null,
        });
    }
    for (const rent of inputs.rentals)
        add({
            id: `rental:${rent.id}`,
            sourceId: rent.id,
            source: "rental",
            name: rent.name,
            detail: `${rent.propertyName} · rent before costs`,
            href: recordHref("rental", rent.id),
            links: {
                source: recordLink("rental", rent.id),
                account: rent.links?.account ?? null,
                property: recordLink("property", rent.propertyId),
            },
            direction: "income",
            currency: rent.currency,
            amount: rent.amount,
            frequency: rent.frequency,
            startDate: rent.startDate,
            endDate: rent.endDate,
            schedule: recurringSchedule(rent.nextDue, rent.frequency),
            issue: null,
        });
    for (const loan of inputs.liabilities) {
        if (loan.effectiveBalance === 0) continue;
        const missing =
            loan.minimumPayment <= 0 || loan.paymentFrequencyKnown === false;
        add({
            id: `liability:${loan.id}`,
            sourceId: loan.id,
            source: "liability",
            name: loan.name,
            detail: "Loan repayment · principal and interest",
            loan: loan.payoff ?? loanPayoffDetails(loan, null),
            href: recordHref("liability", loan.id),
            links: {
                source: recordLink("liability", loan.id),
                account: loan.links?.account ?? null,
            },
            direction: "expense",
            currency: loan.currency,
            amount: missing ? null : loan.minimumPayment,
            frequency: loan.frequency,
            startDate: null,
            endDate: null,
            schedule: loan.nextPaymentDate
                ? recurringSchedule(loan.nextPaymentDate, loan.frequency)
                : null,
            issue: missing
                ? "Set the scheduled repayment and frequency in Liabilities."
                : null,
        });
    }

    // Deduplicate the sources before including active entries in the reporting currency
    const unique = [
        ...new Map(entries.map((entry) => [entry.id, entry])).values(),
    ];
    const active = unique.filter(
        (entry) => entry.active && entry.currency === currency,
    );

    const monthly = (direction: PlanEntry["direction"]): number =>
        round(
            active
                .filter((e) => e.direction === direction)
                .reduce((sum, e) => sum + (e.monthlyAmount ?? 0), 0),
        );
    const monthlyIncome = monthly("income");
    const monthlyExpenses = monthly("expense");

    // Compute annual totals from source amounts to avoid multiplying rounded monthly averages
    const annual = (direction: PlanEntry["direction"]): number =>
        round(
            active
                .filter((entry) => entry.direction === direction)
                .reduce(
                    (sum, entry) =>
                        sum +
                        (entry.amount ?? 0) * ANNUAL_PAYMENTS[entry.frequency],
                    0,
                ),
        );
    const incomplete = active.some(
        (entry) => entry.amount === null || entry.issue !== null,
    );

    return {
        asOf,
        currency,
        entries: unique,
        monthlyIncome,
        monthlyExpenses,
        annualIncome: annual("income"),
        annualExpenses: annual("expense"),
        monthlyAvailable: incomplete
            ? null
            : round(monthlyIncome - monthlyExpenses),
        incomplete,
        excludedCurrencies: [
            ...new Set(
                unique
                    .filter((e) => e.active && e.currency !== currency)
                    .map((e) => e.currency),
            ),
        ].sort(),
    };
};
