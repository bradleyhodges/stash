import type { AllocationPlan } from "@repo/shared/budget/allocation-types";

export const DEFAULT_PAYDAY_SOURCE = "all:fortnight";
export const ALL_PAYDAY_OPTIONS = [
    { value: DEFAULT_PAYDAY_SOURCE, label: "All sources, each fortnight" },
    { value: "all:month", label: "All sources, each month" },
] as const;

export function combinedPaydayFrequency(source: string) {
    if (source === "all:fortnight") return "fortnight";
    if (source === "all:month") return "month";

    return null;
}

export function paydayIncomes(
    plan: Pick<AllocationPlan, "entries" | "currency">,
) {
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
}

export function paydaySourceOptions(
    plan: Pick<AllocationPlan, "entries" | "currency">,
) {
    return [
        ...ALL_PAYDAY_OPTIONS,
        ...paydayIncomes(plan)
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((entry) => ({ value: entry.id, label: entry.name })),
    ];
}

/** Archived or incomplete income defaults fall back to the combined fortnightly view. */
export function resolvePaydaySource(
    plan: Pick<AllocationPlan, "entries" | "currency">,
    source?: string,
) {
    return source &&
        (combinedPaydayFrequency(source) ||
            paydayIncomes(plan).some((entry) => entry.id === source))
        ? source
        : DEFAULT_PAYDAY_SOURCE;
}

export function paydayReceivingAccounts(plan: AllocationPlan) {
    const ids = new Set(paydayIncomes(plan).map((entry) => entry.accountId));

    return plan.accounts
        .filter(
            (account) =>
                account.currency === plan.currency && ids.has(account.id),
        )
        .sort(
            (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        );
}
