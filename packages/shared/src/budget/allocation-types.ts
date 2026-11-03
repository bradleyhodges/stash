import type { BillMatchingStatus } from "../budget-matching/types";
import type { RecordLink } from "../records/links";
import type { TransactionCategory } from "../transactions/types";
import type { BankAccount, Goal } from "../wealth/types";
import type { BudgetEditorState, BudgetPriority } from "./editor-types";
import type { BudgetPlan, PlanEntry } from "./types";

export const SAVINGS_PRESETS = {
    cash_savings: "Cash savings",
    emergency_fund: "Emergency fund",
    holiday: "Holiday savings",
    investments: "Investment savings",
    custom: "Custom allocation",
} as const;
export interface BudgetAssignment {
    showInBillsCalendar?: boolean;
    notifyUpcomingPayments?: boolean;
    sourceKey: string;
    category: string;
    merchant: string;
    payeeId?: string | null;
    description?: string;
    tags?: string[];
    accountId: string | null;
    fundingSourceKey: string | null;
    priority?: BudgetPriority;
    extraMonthlyPayment?: number;
}
export interface SavingsAllocation {
    /** Older drafts omit this field and retain their original AUD denomination. */
    currency?: string;
    id: string;
    name: string;
    preset: keyof typeof SAVINGS_PRESETS;
    mode: "fixed" | "percent" | "remainder";
    amount: number;
    accountId: string | null;
    goalId: string | null;
    enabled: boolean;
}
export type PlanAccount = Pick<
    BankAccount,
    | "id"
    | "href"
    | "name"
    | "currency"
    | "institution"
    | "type"
    | "institutionLogo"
>;
export type RoutedEntry = PlanEntry & {
    extraMonthlyPayment?: number;
    priority?: BudgetPriority;
    matching?: BillMatchingStatus;
    category: string;
    merchant: string;
    payeeId?: string | null;
    description?: string;
    tags?: string[];
    accountId: string | null;
    fundingSourceKey: string | null;
};
export interface ResolvedAllocation extends SavingsAllocation {
    href?: string;
    links?: { account: RecordLink | null; goal: RecordLink | null };
    monthlyAmount: number | null;
    issue: string | null;
    goalName: string | null;
    goalRemaining: number | null;
}
export interface AllocationPlan extends BudgetPlan {
    categories?: TransactionCategory[];
    editor?: BudgetEditorState;
    entries: RoutedEntry[];
    accounts: PlanAccount[];
    goals: Goal[];
    allocations: ResolvedAllocation[];
    monthlySavings: number;
    monthlyUnallocated: number | null;
}
export interface TransferDestination {
    links?: { account: RecordLink | null };
    accountId: string | null;
    accountName: string;
    amount: number;
    expenseAmount: number;
    savingsAmount: number;
    items: {
        name: string;
        amount: number;
        saving: boolean;
        link?: RecordLink;
    }[];
}
export interface PaydayPlan {
    income: Pick<
        RoutedEntry,
        "id" | "name" | "amount" | "frequency" | "accountId" | "href"
    >;
    destinations: TransferDestination[];
    required: number;
    unallocated: number | null;
    issues: string[];
}
