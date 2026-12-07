import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import type { VisualTone } from "../shared/visual-tones";

/** Keep the balance badge consistent with incomplete and empty plans. */
export const budgetBalanceStatus = (
    income: number,
    spending: number,
    surplus: number | null,
): { tone: VisualTone; label: string } => {
    if (surplus === null) return { tone: "amber", label: "Needs review" };
    if (income <= 0 && spending <= 0)
        return { tone: "blue", label: "Ready to plan" };
    if (surplus < 0) return { tone: "amber", label: "Above planned income" };

    return {
        tone: "green",
        label: surplus > 0 ? "Room in your plan" : "Balanced plan",
    };
};

/** Explain which source setup hides available money while preserving known totals. */
export const budgetPlanReviewMessage = (
    plan: Pick<AllocationPlan, "entries" | "allocations" | "currency">,
): string => {
    const missing = plan.entries.filter(
        (entry) =>
            entry.active && entry.currency === plan.currency && entry.issue,
    ).length;
    if (missing)
        return `${missing} linked ${missing === 1 ? "source needs" : "sources need"} an amount or status review. Known amounts are shown above; available money is hidden until these are resolved.`;
    if (
        plan.allocations.some(
            (allocation) => allocation.enabled && allocation.issue,
        )
    )
        return "Review the linked goals in your savings allocations. Available money is hidden until these are resolved.";

    return "Configure take-home pay and rent in Income to compare them with your regular costs.";
};
