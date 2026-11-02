import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import {
    BUDGET_PRIORITIES,
    type BudgetColumn,
} from "@repo/database/budget/editor-types";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";

import {
    BUDGET_INCOME_GROUP,
    budgetCategoryNames,
    budgetGroupId,
} from "./budget-categories";

export interface BudgetItemFilters {
    search: string;
    category: string;
    cadence: string;
    priority: string;
    account: string;
}
export const initialBudgetFilters: BudgetItemFilters = {
    search: "",
    category: "all",
    cadence: "all",
    priority: "all",
    account: "all",
};
export type BudgetSort = {
    column: "name" | BudgetColumn;
    direction: "asc" | "desc";
} | null;

/** Match the monthly budget total; filtering must not change an expense's share. */
export function budgetExpenseShare(
    entry: RoutedEntry,
    plan: AllocationPlan,
): number | null {
    if (
        entry.direction !== "expense" ||
        !entry.active ||
        entry.currency !== plan.currency ||
        entry.monthlyAmount === null ||
        plan.monthlyExpenses <= 0
    )
        return null;

    return (entry.monthlyAmount / plan.monthlyExpenses) * 100;
}

export function budgetGroups(
    plan: AllocationPlan,
    categories: string[],
    itemOrder: string[],
    filters: BudgetItemFilters,
    sort: BudgetSort,
    editing: boolean,
    retainedGroups: ReadonlySet<string> = new Set(),
) {
    const accounts = new Map(
        plan.accounts.map((account) => [account.id, account.name]),
    );
    const order = new Map(itemOrder.map((id, index) => [id, index]));
    const rows = plan.entries.filter(
        (entry) =>
            (!entry.endDate || entry.endDate >= plan.asOf) &&
            (editing ||
                ((filters.category === "all" ||
                    budgetGroupId(entry) === filters.category) &&
                    (filters.cadence === "all" ||
                        entry.frequency === filters.cadence) &&
                    (filters.priority === "all" ||
                        (entry.priority ?? "flexible") === filters.priority) &&
                    (filters.account === "all" ||
                        (filters.account === "unassigned"
                            ? !entry.accountId || !accounts.has(entry.accountId)
                            : entry.accountId === filters.account)) &&
                    `${entry.name} ${entry.merchant} ${entry.category} ${accounts.get(entry.accountId ?? "") ?? ""}`
                        .toLocaleLowerCase()
                        .includes(filters.search.trim().toLocaleLowerCase()))),
    );
    const value = (
        entry: RoutedEntry,
        column: NonNullable<BudgetSort>["column"],
    ): string | number => {
        switch (column) {
            case "amount":
                return entry.amount ?? -Infinity;
            case "percent":
                return budgetExpenseShare(entry, plan) ?? -Infinity;
            case "monthly":
            case "weekly":
            case "yearly":
                return entry.monthlyAmount ?? -Infinity;
            case "account":
                return accounts.get(entry.accountId ?? "") ?? "";
            case "cadence":
                return PLAN_FREQUENCIES[entry.frequency];
            case "priority":
                return Object.keys(BUDGET_PRIORITIES).indexOf(
                    entry.priority ?? "flexible",
                );
            case "status":
                return entry.matching?.status ?? "needs_matching";
            default:
                return entry[column];
        }
    };
    rows.sort((a, b) => {
        if (sort && !editing) {
            const av = value(a, sort.column),
                bv = value(b, sort.column);
            const compared =
                typeof av === "number" && typeof bv === "number"
                    ? av === bv
                        ? 0
                        : av > bv
                          ? 1
                          : -1
                    : String(av).localeCompare(String(bv));
            if (compared) return compared * (sort.direction === "asc" ? 1 : -1);
        }

        return (
            (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
                (order.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
            a.name.localeCompare(b.name)
        );
    });
    const expenses = rows.filter((row) => row.direction === "expense");
    const retainedCategories = editing
        ? [...retainedGroups]
              .filter((id) => id.startsWith("category:"))
              .map((id) => ({ category: id.slice(9) }))
        : [];

    return [
        {
            id: BUDGET_INCOME_GROUP,
            category: "Income",
            income: true,
            entries: rows.filter((row) => row.direction === "income"),
        },
        ...budgetCategoryNames(
            { ...plan, entries: [...expenses, ...retainedCategories] },
            categories,
        ).map((category) => ({
            id: `category:${category}`,
            category,
            income: false,
            entries: expenses.filter((row) => row.category === category),
        })),
    ].filter(
        (group) =>
            group.entries.length > 0 ||
            (editing && retainedGroups.has(group.id)),
    );
}
