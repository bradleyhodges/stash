import type { AllocationPlan } from "@repo/shared/budget/allocation-types";

export const DEFAULT_PAYDAY_SOURCE = "all:fortnight";
export const ALL_PAYDAY_OPTIONS = [
    { value: DEFAULT_PAYDAY_SOURCE, label: "All sources, each fortnight" },
    { value: "all:month", label: "All sources, each month" },
] as const;

/** Recognises the editor's two combined-income choices. */
export const combinedPaydayFrequency = (
    source: string,
): "fortnight" | "month" | null => {
    if (source === "all:fortnight") return "fortnight";
    if (source === "all:month") return "month";

    return null;
};

/** Selects active, usable income in the plan's reporting currency. */
export const paydayIncomes = (
    plan: Pick<AllocationPlan, "entries" | "currency">,
): AllocationPlan["entries"] => {
    return plan.entries
        .filter(
            (entry) =>
                entry.active &&
                entry.direction === "income" &&
                entry.currency === plan.currency &&
                !entry.issue &&
                (entry.amount ?? 0) > 0,
        )
        .sort((a, b) => a.id.localeCompare(b.id));
};

/** Builds the combined and individual income source choices. */
export const paydaySourceOptions = (
    plan: Pick<AllocationPlan, "entries" | "currency">,
): { value: string; label: string }[] => {
    return [
        ...ALL_PAYDAY_OPTIONS,
        ...paydayIncomes(plan)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((entry) => ({ value: entry.id, label: entry.name })),
    ];
};

/** Archived or incomplete income defaults fall back to the combined fortnightly view. */
export const resolvePaydaySource = (
    plan: Pick<AllocationPlan, "entries" | "currency">,
    source?: string,
): string => {
    return source &&
        (combinedPaydayFrequency(source) ||
            paydayIncomes(plan).some((entry) => entry.id === source))
        ? source
        : DEFAULT_PAYDAY_SOURCE;
};

/** Returns owned accounts that receive qualifying plan income. */
export const paydayReceivingAccounts = (
    plan: AllocationPlan,
): AllocationPlan["accounts"] => {
    const ids = new Set(paydayIncomes(plan).map((entry) => entry.accountId));

    return plan.accounts
        .filter(
            (account) =>
                account.currency === plan.currency && ids.has(account.id),
        )
        .sort(
            (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        );
};
