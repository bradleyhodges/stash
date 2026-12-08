import type { CashFlow } from "@repo/database/transactions/cash-flow";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";

export interface CategorySpending {
    name: string;
    budget: number;
    spent: number | null;
    used: number | null;
    remaining: number | null;
}

/**
 * Compares planned monthly expenses with posted outflows in the same currency.
 * Budget-only and transaction-only categories both appear in the result.
 */
export const spendingByCategory = (
    plan: Pick<AllocationPlan, "entries" | "currency">,
    report?: Pick<CashFlow, "categories" | "currency">,
): CategorySpending[] => {
    const actuals =
        report?.currency === plan.currency ? report.categories : null;
    const totals = new Map<
        string,
        { name: string; budget: number; spent: number }
    >();

    /** Uses the same case-insensitive category names as the transactions filter. */
    const category = (name: string) => {
        const label = name.trim() || "Uncategorised";
        const key = label.toLocaleLowerCase("en-AU");
        const existing = totals.get(key);
        if (existing) return existing;

        const total = { name: label, budget: 0, spent: 0 };
        totals.set(key, total);

        return total;
    };

    // Count only active expenses and keep savings outside the spending budget
    for (const entry of plan.entries) {
        if (
            entry.active &&
            entry.direction === "expense" &&
            entry.currency === plan.currency &&
            entry.monthlyAmount !== null &&
            entry.monthlyAmount > 0
        )
            category(entry.category).budget += entry.monthlyAmount;
    }

    // Add unbudgeted outflows as their own rows so they stay visible in the comparison
    for (const actual of actuals ?? [])
        category(actual.name).spent += actual.amount;

    // Compare the displayed minor units so a rounding difference cannot flag overspending
    const precision =
        new Intl.NumberFormat("en-AU", {
            style: "currency",
            currency: plan.currency,
        }).resolvedOptions().maximumFractionDigits ?? 2;
    const scale = 10 ** precision;

    return [...totals.values()]
        .map(({ name, budget, spent }) => {
            const budgetUnits = Math.round((budget + Number.EPSILON) * scale);
            const spentUnits = Math.round((spent + Number.EPSILON) * scale);

            return {
                name,
                budget: budgetUnits / scale,
                spent: actuals ? spentUnits / scale : null,
                used:
                    actuals && budgetUnits > 0
                        ? (spentUnits / budgetUnits) * 100
                        : null,
                remaining: actuals ? (budgetUnits - spentUnits) / scale : null,
            };
        })
        .sort(
            (a, b) =>
                b.budget - a.budget ||
                (b.spent ?? 0) - (a.spent ?? 0) ||
                a.name.localeCompare(b.name, "en-AU"),
        );
};
