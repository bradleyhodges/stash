import type { PlanSource } from "@repo/shared/budget/types";
import type { TransactionCategory } from "@repo/shared/transactions/types";

/** Stable preset keys survive changes to the labels shown on linked budget sources. */
export const SOURCE_PRESETS = {
    liability: "debt-payments",
    employment: "salary",
    rental: "rental-income",
    budget: null,
} as const;

/** Uses the owner's current label for new sources and leaves a removed preset unassigned. */
export const defaultBudgetCategory = (
    source: PlanSource,
    categories?: readonly TransactionCategory[],
): string => {
    const preset = SOURCE_PRESETS[source];
    if (!preset) return "Uncategorised";

    // Pure planning calculations can run before an owner catalogue is available
    if (!categories)
        return source === "liability"
            ? "Debt Payments"
            : source === "employment"
              ? "Salary"
              : "Rental income";

    return (
        categories.find((category) => category.preset === preset)?.name ??
        "Uncategorised"
    );
};
