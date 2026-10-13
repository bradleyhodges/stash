import type { Budget, Frequency, Goal, Snapshot } from "./types";

export const ANNUAL_PERIODS: Record<Frequency, number> = {
    week: 52,
    fortnight: 26,
    month: 12,
    "two-months": 6,
    quarter: 4,
    year: 1,
};
export const FREQUENCY_LABELS: Record<Frequency, string> = {
    week: "Weekly",
    fortnight: "Fortnightly",
    month: "Monthly",
    "two-months": "Every two months",
    quarter: "Quarterly",
    year: "Yearly",
};
export const FREQUENCY_LABELS_SINGULAR: Record<Frequency, string> = {
    week: "Week",
    fortnight: "Fortnight",
    month: "Month",
    "two-months": "Two months",
    quarter: "Quarter",
    year: "Year",
};

/** Annualised monthly averages, not a forecast of which bills fall in a month. */
export function monthlyAmount(item: Budget) {
    return (item.amount * ANNUAL_PERIODS[item.frequency]) / 12;
}

/** Keep currencies separate when grouping the records visible on a page. */
export function budgetGroups(items: Budget[]) {
    const groups = new Map<
        string,
        {
            key: string;
            frequency: Frequency;
            currency: string;
            items: Budget[];
            monthly: number;
        }
    >();
    for (const item of items) {
        const key = `${item.frequency}:${item.currency}`;
        const group = groups.get(key) ?? {
            key,
            frequency: item.frequency,
            currency: item.currency,
            items: [],
            monthly: 0,
        };
        group.items.push(item);
        group.monthly += monthlyAmount(item);
        groups.set(key, group);
    }
    return [...groups.values()].sort(
        (a, b) =>
            ANNUAL_PERIODS[b.frequency] - ANNUAL_PERIODS[a.frequency] ||
            a.currency.localeCompare(b.currency),
    );
}

/** AUD-only plan totals use all loaded items, independent of view filters. */
export function budgetOverview(items: Budget[]) {
    const aud = items.filter((item) => item.currency === "AUD");
    const income = aud
        .filter((item) => item.direction === "income")
        .reduce((sum, item) => sum + monthlyAmount(item), 0);
    const expenses = aud
        .filter((item) => item.direction === "expense")
        .sort((a, b) => monthlyAmount(b) - monthlyAmount(a));
    const spending = expenses.reduce(
        (sum, item) => sum + monthlyAmount(item),
        0,
    );
    return {
        income,
        spending,
        surplus: income - spending,
        expenses,
        excluded: items.length - aud.length,
    };
}

/** Dates are local calendar dates; reaching the target takes precedence over its deadline. */
export function goalProgress(goal: Goal, asOf: string) {
    const complete =
        goal.targetAmount > 0 && goal.savedAmount >= goal.targetAmount;
    return {
        percent:
            goal.targetAmount > 0
                ? Math.max(
                      0,
                      Math.min(
                          100,
                          (goal.savedAmount / goal.targetAmount) * 100,
                      ),
                  )
                : 0,
        remaining: Math.max(0, goal.targetAmount - goal.savedAmount),
        status: complete
            ? ("complete" as const)
            : goal.targetDate && goal.targetDate < asOf
              ? ("overdue" as const)
              : ("active" as const),
    };
}

export type HistoryRange = "90d" | "1y" | "all";
/** Preserve actual observation dates. Incomplete and foreign-currency snapshots cannot form an AUD trend. */
export function snapshotSeries(
    snapshots: Snapshot[],
    range: HistoryRange = "all",
) {
    const points = snapshots
        .filter((item) => item.currency === "AUD" && !item.incomplete)
        .map((item) => ({
            date: item.date,
            timestamp: Date.parse(`${item.date}T00:00:00Z`),
            value: item.assets + item.super - item.liabilities,
        }))
        .filter(
            (item) =>
                Number.isFinite(item.timestamp) && Number.isFinite(item.value),
        )
        .sort((a, b) => a.timestamp - b.timestamp);
    const end = points.at(-1)?.timestamp;
    if (end === undefined || range === "all") return points;
    const days = range === "90d" ? 90 : 365;
    return points.filter((item) => item.timestamp >= end - days * 86_400_000);
}
