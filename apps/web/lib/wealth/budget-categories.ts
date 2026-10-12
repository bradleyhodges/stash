import type { AllocationPlan } from "@repo/database/budget/allocation-types";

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
