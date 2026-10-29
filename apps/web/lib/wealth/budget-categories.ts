import type { AllocationPlan } from "@repo/database/budget/allocation-types";

export const BUDGET_INCOME_GROUP = "income";

/** Income is a display group; the source category remains available on each record. */
export function budgetGroupId(entry: {
    direction: "income" | "expense";
    category: string;
}): string {
    return entry.direction === "income"
        ? BUDGET_INCOME_GROUP
        : `category:${entry.category}`;
}

/** Keep assigned legacy/source groups, but never revive empty groups from saved ordering. */
export function budgetCategoryNames(
    plan: Pick<AllocationPlan, "categories" | "editor"> & {
        entries: { category: string }[];
    },
    order = plan.editor?.categoryOrder ?? [],
): string[] {
    const available = new Set([
        ...(plan.categories ?? []).map((category) => category.name),
        ...plan.entries.map((entry) => entry.category),
    ]);

    return [
        ...new Set([
            ...order.filter((name) => available.has(name)),
            ...available,
        ]),
    ];
}
