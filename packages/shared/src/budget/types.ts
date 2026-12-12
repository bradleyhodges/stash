import type { RecordLink } from "../records/links";
import type { Budget, Frequency } from "../wealth/types";
import type { LoanPayoffDetails } from "./loan-payoff-types";
import type { RecurrenceExceptions } from "./recurrence-types";

export type PlanSource = "employment" | "rental" | "liability" | "budget";
export type PlanFrequency =
    | Frequency
    | "four-weeks"
    | "two-months"
    | "twice-monthly";
export type PlanSchedule = RecurrenceExceptions &
    (
        | { kind: "interval"; anchor: string; days: number }
        | { kind: "monthly"; anchor: string; months: number; days: number[] }
    );

/** A reference to the original record, never a copied budget row. */
export interface PlanEntry {
    showInBillsCalendar?: boolean;
    notifyUpcomingPayments?: boolean;
    links?: {
        source: RecordLink;
        account?: RecordLink | null;
        funding?: RecordLink | null;
        property?: RecordLink | null;
        employer?: RecordLink | null;
    };
    id: string;
    sourceId: string;
    source: PlanSource;
    name: string;
    detail: string;
    href: string;
    direction: "income" | "expense";
    currency: string;
    amount: number | null;
    frequency: PlanFrequency;
    monthlyAmount: number | null;
    startDate: string | null;
    endDate: string | null;
    active: boolean;
    schedule: PlanSchedule | null;
    /** A matched budget payment establishes the cadence for dates after that payment. */
    lastMatchedPaymentDate?: string;
    issue: string | null;
    /** Only manual entries can be edited in Budget. */
    budget?: Budget;
    loan?: LoanPayoffDetails;
}
export interface BudgetPlan {
    asOf: string;
    currency: string;
    entries: PlanEntry[];
    monthlyIncome: number;
    monthlyExpenses: number;
    /** Annual totals use source precision, not rounded monthly display values. */
    annualIncome: number;
    annualExpenses: number;
    /** Unknown commitments must not be presented as disposable income. */
    monthlyAvailable: number | null;
    incomplete: boolean;
    excludedCurrencies: string[];
}
export interface PlanOccurrence {
    id: string;
    date: string;
    entry: PlanEntry & { amount: number };
}
