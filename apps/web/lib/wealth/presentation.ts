import type { Frequency, Goal, Snapshot } from "./types";

const _FREQUENCY_LABELS: Record<Frequency, string> = {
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
/**
 * Preserve actual observation dates in the requested currency.
 *
 * Comparisons default to complete records. History displays can opt into saved
 * incomplete totals and retain their quality flag rather than hiding them.
 */
export const snapshotSeries = (
    snapshots: Snapshot[],
    range: HistoryRange = "all",
    currency = "AUD",
    { includeIncomplete = false }: { includeIncomplete?: boolean } = {},
) => {
    const points = snapshots
        .filter(
            (item) =>
                item.currency === currency &&
                (includeIncomplete || !item.incomplete),
        )
        .map((item) => ({
            date: item.date,
            timestamp: Date.parse(`${item.date}T00:00:00Z`),
            value: item.assets + item.super - item.liabilities,
            incomplete: item.incomplete,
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
};
