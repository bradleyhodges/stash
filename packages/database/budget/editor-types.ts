import type { Budget } from "../wealth/types";
import type { BudgetAssignment } from "./allocation-types";

export const BUDGET_PRIORITIES = {
    essential: "Essential",
    important: "Important",
    flexible: "Flexible",
    optional: "Optional",
} as const;
export type BudgetPriority = keyof typeof BUDGET_PRIORITIES;
export const BUDGET_COLUMNS = [
    "merchant",
    "amount",
    "cadence",
    "percent",
    "monthly",
    "weekly",
    "yearly",
    "account",
    "priority",
    "status",
] as const;
export type BudgetColumn = (typeof BUDGET_COLUMNS)[number];
export const DEFAULT_BUDGET_COLUMNS: BudgetColumn[] = [
    "merchant",
    "amount",
    "cadence",
    "percent",
    "account",
    "priority",
    "status",
];
export const DEFAULT_BUDGET_PRIORITY: BudgetPriority = "flexible";
export interface BudgetEditorState {
    revision: string;
    categoryOrder: string[];
    itemOrder: string[];
    visibleColumns: BudgetColumn[];
    showCategoryTotals: boolean;
    showCents: boolean;
}
/** Linked sources carry routing only; their amounts remain owned by their source. */
export interface BudgetEditorItem extends BudgetAssignment {
    priority: BudgetPriority;
    budget?: Budget;
}
