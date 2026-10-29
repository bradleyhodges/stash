import type { AllocationPlan } from "@repo/database/budget/allocation-types";

const categoryColors = [
    "#2563eb",
    "#0f766e",
    "#b45309",
    "#be185d",
    "#6d28d9",
    "#0369a1",
    "#4d7c0f",
];

/** Keep unconfigured and legacy categories identifiable across sorting and filtering. */
export function budgetCategoryColor(
    name: string,
    configured?: string | null,
): string {
    if (configured?.trim()) return configured;
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;

    return categoryColors[hash % categoryColors.length];
}

/** Use the full current plan, including savings, rather than visible table rows. */
export function budgetSummary(plan: AllocationPlan) {
    const allocated = plan.monthlyExpenses + plan.monthlySavings;
    const total = allocated + Math.max(0, plan.monthlyUnallocated ?? 0);
    const categories = new Map(
        plan.categories?.map((category) => [category.name, category]),
    );
    const amounts = new Map<string, number>();
    for (const entry of plan.entries) {
        if (
            !entry.active ||
            entry.direction !== "expense" ||
            entry.currency !== plan.currency ||
            !(entry.monthlyAmount !== null && entry.monthlyAmount > 0)
        )
            continue;
        amounts.set(
            entry.category,
            (amounts.get(entry.category) ?? 0) + entry.monthlyAmount,
        );
    }
    const rows = [...amounts].map(([name, value]) => ({
        id: `category:${name}`,
        name,
        value,
        color: budgetCategoryColor(name, categories.get(name)?.colour),
    }));
    if (plan.monthlySavings > 0)
        rows.push({
            id: "savings",
            name: "Savings allocations",
            value: plan.monthlySavings,
            color: "#0f766e",
        });
    if ((plan.monthlyUnallocated ?? 0) > 0)
        rows.push({
            id: "unallocated",
            name: "Unallocated",
            value: plan.monthlyUnallocated ?? 0,
            color: "#64748b",
        });

    return {
        allocated,
        unallocated: plan.monthlyUnallocated,
        incomeShare:
            plan.monthlyIncome > 0
                ? (allocated / plan.monthlyIncome) * 100
                : null,
        rows: rows
            .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
            .map((row) => ({
                ...row,
                share: total > 0 ? (row.value / total) * 100 : 0,
            })),
    };
}
