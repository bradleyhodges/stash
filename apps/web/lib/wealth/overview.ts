import { planOccurrences } from "@repo/database/budget/schedule";
import {
    addFlowDays,
    type CashFlow,
    currentFlowMonth,
} from "@repo/database/transactions/cash-flow";
import { transactionQueryParams } from "@repo/database/transactions/filters";
import type { ResolvedAllocation } from "@repo/shared/budget/allocation-types";
import type { PlanEntry, PlanOccurrence } from "@repo/shared/budget/types";

import { accountHealth } from "./account-view";
import { dateLabel, money, percent } from "./format";
import { goalProgress, snapshotSeries } from "./presentation";
import type {
    Asset,
    BankAccount,
    Goal,
    Holding,
    Liability,
    LiabilityKind,
    Snapshot,
    SuperAccount,
} from "./types";

const DAY_MS = 86_400_000;
const AVERAGE_MONTH_DAYS = 30.4375;

/** The number of complete calendar months that describe a "typical" month of spending. */
export const BASELINE_MONTHS = 3;

/** Inclusive civil-date range, matching the cash-flow API's `from`/`to` contract. */
export interface DateRange {
    from: string;
    to: string;
}

/** The three cash-flow windows that the overview compares against one another. */
export interface OverviewPeriods {
    /** Today's Perth calendar date. */
    today: string;
    /** The current month to date. */
    current: DateRange;
    /** The whole of the previous calendar month. */
    previous: DateRange;
    /** The complete calendar months that precede the current month. */
    baseline: DateRange & { months: number };
}

const monthNameFormatter = new Intl.DateTimeFormat("en-AU", {
    month: "long",
    timeZone: "UTC",
});

const shortMonthFormatter = new Intl.DateTimeFormat("en-AU", {
    month: "short",
    timeZone: "UTC",
});

const monthYearFormatter = new Intl.DateTimeFormat("en-AU", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
});

/**
 * Parses a civil `YYYY-MM-DD` date as UTC midnight.
 *
 * Civil dates are compared without a timezone so that daylight-saving changes
 * never move a calendar day.
 *
 * @param day - A civil date.
 * @returns The UTC timestamp, or `NaN` for an invalid date.
 */
const civil = (day: string): number =>
    Date.parse(`${day.slice(0, 10)}T00:00:00Z`);

/**
 * Moves the first day of a month by a whole number of months.
 *
 * @param firstOfMonth - A `YYYY-MM-01` civil date.
 * @param months - The signed number of months to move.
 * @returns The first day of the resulting month.
 */
const shiftMonth = (firstOfMonth: string, months: number): string => {
    const date = new Date(civil(firstOfMonth));

    // Date.UTC normalises month overflow, so December + 1 becomes January.
    return new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
    )
        .toISOString()
        .slice(0, 10);
};

/**
 * Counts the days in the calendar month containing a civil date.
 *
 * @param day - Any civil date within the month.
 * @returns The number of days in that month.
 */
const daysInMonth = (day: string): number => {
    const date = new Date(civil(day));

    return new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
    ).getUTCDate();
};

/**
 * Rounds a currency amount to whole cents to suppress floating-point drift.
 *
 * @param value - The amount in major units.
 * @returns The amount rounded to two decimal places.
 */
const cents = (value: number): number => Math.round(value * 100) / 100;

/**
 * Formats a month for prose, such as "October".
 *
 * @param day - Any civil date within the month.
 * @returns The month's long name.
 */
export const monthName = (day: string): string =>
    monthNameFormatter.format(new Date(civil(day)));

/**
 * Formats a month and year for compact prose, such as "Mar 2027".
 *
 * @param day - Any civil date within the month.
 * @returns The abbreviated month and year.
 */
export const monthYear = (day: string): string =>
    monthYearFormatter.format(new Date(civil(day)));

/**
 * Describes a range of whole months, such as "Aug–Oct".
 *
 * @param range - The inclusive range to describe.
 * @returns A short label naming the first and last month.
 */
export const monthSpan = (range: DateRange): string => {
    const first = shortMonthFormatter.format(new Date(civil(range.from)));
    const last = shortMonthFormatter.format(new Date(civil(range.to)));

    return first === last ? first : `${first}–${last}`;
};

/**
 * Builds a transactions-page link for a date range and optional categories.
 *
 * @param range - The inclusive date range to open.
 * @param categories - Optional category names to pre-filter.
 * @returns A relative URL to the transactions page.
 */
export const transactionsHref = (
    range: DateRange,
    categories?: string[],
): string =>
    `/transactions?${transactionQueryParams({ ...range, categories })}`;

/**
 * Resolves the overview's comparison windows for the current Perth date.
 *
 * The windows use the same Perth calendar as the cash-flow aggregation, so the
 * month boundaries shown here agree with those used by the server.
 *
 * @param now - The instant to resolve; defaults to the current time.
 * @returns The current, previous and baseline periods.
 */
export const overviewPeriods = (now = new Date()): OverviewPeriods => {
    // Resolve the current month to date on the Perth calendar.
    const current = currentFlowMonth(now);

    // The previous month ends the day before the current month begins.
    const previousTo = addFlowDays(current.from, -1);
    const previous = { from: `${previousTo.slice(0, 7)}-01`, to: previousTo };

    // The baseline covers the complete months before the current month.
    const baseline = {
        from: shiftMonth(current.from, -BASELINE_MONTHS),
        to: previousTo,
        months: BASELINE_MONTHS,
    };

    return { today: current.to, current, previous, baseline };
};

export type NetWorthRange = "1m" | "3m" | "1y" | "all";

export const NET_WORTH_RANGES: readonly {
    value: NetWorthRange;
    label: string;
    description: string;
}[] = [
    { value: "1m", label: "1M", description: "the last month" },
    { value: "3m", label: "3M", description: "the last three months" },
    { value: "1y", label: "1Y", description: "the last year" },
    { value: "all", label: "All", description: "your recorded history" },
];

const RANGE_DAYS: Record<Exclude<NetWorthRange, "all">, number> = {
    "1m": 31,
    "3m": 92,
    "1y": 366,
};

export interface NetWorthPoint {
    date: string;
    timestamp: number;
    value: number;
    incomplete: boolean;
}

export interface NetWorthChange {
    amount: number;
    /** Null when the starting value is zero, where a percentage is undefined. */
    percent: number | null;
    from: string;
    to: string;
}

export interface NetWorthTrend {
    points: NetWorthPoint[];
    change: NetWorthChange | null;
    /** Whether the displayed period includes missing or older source values. */
    incomplete: boolean;
    /** True only when the entire loaded history is complete and the latest is highest. */
    latestIsPeak: boolean;
}

/**
 * Selects saved snapshots for a period and compares fully covered periods.
 *
 * Incomplete totals remain visible with their quality flag, but do not produce
 * gain, loss or peak claims. Foreign-currency observations are excluded. Changes
 * include deposits and withdrawals; they are not investment returns.
 *
 * @param snapshots - Saved snapshots, in any order.
 * @param range - The period ending at the latest saved snapshot.
 * @param currency - The reporting currency.
 * @returns The points to chart, the change across them and whether the latest value is a peak.
 */
export const netWorthTrend = (
    snapshots: Snapshot[],
    range: NetWorthRange,
    currency: string,
): NetWorthTrend => {
    // A saved total is still history when a source balance is missing or old.
    const history = snapshotSeries(snapshots, "all", currency, {
        includeIncomplete: true,
    });
    const latest = history.at(-1);

    // Keep the points that fall within the requested window ending at the latest snapshot.
    const points =
        latest && range !== "all"
            ? history.filter(
                  (point) =>
                      point.timestamp >=
                      latest.timestamp - RANGE_DAYS[range] * DAY_MS,
              )
            : history;
    const first = points[0];
    const incomplete = points.some((point) => point.incomplete);

    // Avoid presenting changes in data coverage as changes in wealth.
    const change =
        first && latest && points.length > 1 && !incomplete
            ? {
                  amount: cents(latest.value - first.value),
                  percent:
                      first.value === 0
                          ? null
                          : ((latest.value - first.value) /
                                Math.abs(first.value)) *
                            100,
                  from: first.date,
                  to: latest.date,
              }
            : null;

    // Compare the latest value with the whole loaded history, not just the window.
    const latestIsPeak =
        !!latest &&
        history.length > 1 &&
        history.every(
            (point) => !point.incomplete && point.value <= latest.value,
        );

    return { points, change, incomplete, latestIsPeak };
};

export type OwnKey =
    | "cash"
    | "investments"
    | "super"
    | "property"
    | "vehicles"
    | "other";

export type OweKey = LiabilityKind;

export interface SheetPart<K extends string> {
    key: K;
    label: string;
    amount: number;
}

export interface BalanceSheet {
    own: SheetPart<OwnKey>[];
    owe: SheetPart<OweKey>[];
    ownTotal: number;
    oweTotal: number;
    /** Positive balances in standalone bank accounts, used for the cash buffer. */
    cash: number;
}

/** Display order for what is owned; it runs from most to least accessible. */
export const OWN_LABELS: Record<OwnKey, string> = {
    cash: "Cash",
    investments: "Investments",
    super: "Super",
    property: "Property",
    vehicles: "Vehicles",
    other: "Other assets",
};

export const OWE_LABELS: Record<OweKey, string> = {
    mortgage: "Home loans",
    vehicle: "Vehicle loans",
    personal: "Personal loans",
    credit: "Credit cards",
    other: "Other debts",
};

/**
 * Splits what is owned and owed into the categories shown on the overview.
 *
 * The rules mirror the server's net-worth summary: bank accounts linked to a
 * liability are counted once (through the liability), positive balances on
 * those linked accounts count as cash, overdrawn standalone accounts count as
 * debt, and records in other currencies are excluded rather than converted.
 *
 * @param portfolio - The portfolio records from the wealth read.
 * @param currency - The reporting currency.
 * @returns Non-zero parts in display order, their totals and the cash balance.
 */
export const balanceSheet = (
    portfolio: {
        assets: Asset[];
        accounts: BankAccount[];
        liabilities: Liability[];
        holdings: Holding[];
        superAccounts: SuperAccount[];
    },
    currency: string,
): BalanceSheet => {
    // Restrict every collection to the reporting currency.
    const liabilities = portfolio.liabilities.filter(
        (liability) => liability.currency === currency,
    );

    // Accounts linked to a liability are represented by that liability instead.
    const linked = new Set(
        liabilities.flatMap((liability) =>
            liability.linkedAccountId ? [liability.linkedAccountId] : [],
        ),
    );
    const linkedBalances = new Map<string, number>();

    const own: Record<OwnKey, number> = {
        cash: 0,
        investments: 0,
        super: 0,
        property: 0,
        vehicles: 0,
        other: 0,
    };
    const owe: Record<OweKey, number> = {
        mortgage: 0,
        vehicle: 0,
        personal: 0,
        credit: 0,
        other: 0,
    };

    // Index linked balances as we account for standalone cash and overdrafts.
    for (const account of portfolio.accounts) {
        if (account.currency !== currency) continue;
        const balance = account.balance ?? 0;

        if (linked.has(account.id)) {
            if (!linkedBalances.has(account.id))
                linkedBalances.set(account.id, balance);
            continue;
        }

        if (balance >= 0) own.cash += balance;
        else owe[/credit/i.test(account.type) ? "credit" : "other"] -= balance;
    }

    // A bank-linked liability in credit holds cash; otherwise it contributes its balance.
    for (const liability of liabilities) {
        if (liability.balanceSource === "bank" && liability.linkedAccountId)
            own.cash += Math.max(
                linkedBalances.get(liability.linkedAccountId) ?? 0,
                0,
            );

        owe[liability.type] += Math.max(liability.effectiveBalance ?? 0, 0);
    }

    // Value holdings, super and owned assets in the reporting currency.
    for (const holding of portfolio.holdings)
        if (holding.currency === currency)
            own.investments += holding.units * holding.currentPrice;

    for (const account of portfolio.superAccounts)
        if (account.currency === currency) own.super += account.balance;

    for (const asset of portfolio.assets)
        if (asset.currency === currency)
            own[
                asset.kind === "property"
                    ? "property"
                    : asset.kind === "vehicle"
                      ? "vehicles"
                      : "other"
            ] += asset.currentValue;

    // Keep non-zero parts in a stable display order so colours follow the category.
    const ownParts = (Object.keys(OWN_LABELS) as OwnKey[])
        .map((key) => ({
            key,
            label: OWN_LABELS[key],
            amount: cents(Math.max(own[key], 0)),
        }))
        .filter((part) => part.amount > 0);
    const oweParts = (Object.keys(OWE_LABELS) as OweKey[])
        .map((key) => ({
            key,
            label: OWE_LABELS[key],
            amount: cents(owe[key]),
        }))
        .filter((part) => part.amount > 0);

    return {
        own: ownParts,
        owe: oweParts,
        ownTotal: cents(ownParts.reduce((sum, part) => sum + part.amount, 0)),
        oweTotal: cents(oweParts.reduce((sum, part) => sum + part.amount, 0)),
        cash: cents(own.cash),
    };
};

export interface PacePoint {
    day: number;
    /** Cumulative spending this month; null after today. */
    current: number | null;
    /** Cumulative spending last month; null beyond that month's length. */
    previous: number | null;
}

export interface SpendingPace {
    points: PacePoint[];
    /** Today's day of the month. */
    day: number;
    spent: number;
    previousToDate: number;
    previousTotal: number;
    /** Positive when this month is ahead of last month's pace. */
    difference: number;
    /** This month's total if the remaining days follow last month's pattern. */
    projected: number;
}

/**
 * Accumulates a daily cash-flow series into running spending totals.
 *
 * Totals are accumulated in whole cents so that a long month of small
 * purchases does not drift through floating-point addition.
 *
 * @param flow - A cash flow reported at daily intervals.
 * @returns Cumulative spending indexed by day of the month, starting at day one.
 */
const cumulativeSpending = (flow: CashFlow): number[] => {
    let total = 0;

    return flow.points.map((point) => {
        total += Math.round(point.outflow * 100);

        return total / 100;
    });
};

/**
 * Compares this month's cumulative spending with last month's at the same day.
 *
 * @param current - This month to date, at daily intervals.
 * @param previous - The whole of last month, at daily intervals.
 * @param today - Today's civil date.
 * @returns The comparison, or null when either series is not daily.
 */
export const spendingPace = (
    current: CashFlow,
    previous: CashFlow,
    today: string,
): SpendingPace | null => {
    // Pace needs one point per day; wider buckets cannot be aligned by day.
    if (current.interval !== "day" || previous.interval !== "day") return null;

    const day = Number(today.slice(8, 10));
    const thisMonth = cumulativeSpending(current);
    const lastMonth = cumulativeSpending(previous);

    // The axis spans whichever month is longer so neither line is truncated.
    const length = Math.max(daysInMonth(current.from), lastMonth.length);
    const points = Array.from({ length }, (_, index) => ({
        day: index + 1,
        current:
            index < day ? (thisMonth[index] ?? thisMonth.at(-1) ?? 0) : null,
        previous: lastMonth[index] ?? null,
    }));

    // Compare against last month at the same day, or its total if it was shorter.
    const spent = thisMonth.at(-1) ?? 0;
    const previousToDate = lastMonth[Math.min(day, lastMonth.length) - 1] ?? 0;

    // Estimate the month end by adding what last month spent after this day.
    const previousTotal = lastMonth.at(-1) ?? 0;

    return {
        points,
        day,
        spent,
        previousToDate,
        previousTotal,
        difference: cents(spent - previousToDate),
        projected: cents(spent + Math.max(previousTotal - previousToDate, 0)),
    };
};

/**
 * Measures how many months of a baseline window actually contain bank activity.
 *
 * A newly connected bank feed would otherwise make a three-month average look
 * artificially low, so averages are divided by the covered months instead.
 *
 * @param flow - The baseline cash flow.
 * @param nominal - The number of months the window was requested for.
 * @returns The covered months, between zero and `nominal`.
 */
export const coveredMonths = (flow: CashFlow, nominal: number): number => {
    // Find the first bucket that recorded any money moving.
    const first = flow.points.find(
        (point) => point.inflow > 0 || point.outflow > 0,
    );

    if (!first) return 0;

    // Measure from that bucket to the end of the window, inclusive.
    const days = (civil(flow.to) - civil(first.date)) / DAY_MS + 1;

    return Math.min(nominal, Math.round((days / AVERAGE_MONTH_DAYS) * 10) / 10);
};

export interface CategoryRow {
    name: string;
    /** Spending this month to date. */
    current: number;
    /** Average monthly spending across the baseline; null when no baseline exists. */
    typical: number | null;
    /** A transactions link pre-filtered to the category, where one applies. */
    href: string | null;
}

const UNLINKED_CATEGORIES = new Set(["Uncategorised", "Remaining categories"]);

/**
 * Lines up this month's category spending against a typical month.
 *
 * Categories are ranked by the larger of their current and typical spending,
 * so a usually large category stays visible early in the month. The tail is
 * folded into one row so the list stays readable.
 *
 * @param current - This month's cash flow to date.
 * @param baseline - The baseline cash flow, when it has loaded.
 * @param months - The covered baseline months used for the average.
 * @param range - The current period, used for transaction links.
 * @param limit - The maximum number of named categories.
 * @returns The ranked rows, ending with an "Everything else" row when needed.
 */
export const categoryComparison = (
    current: CashFlow,
    baseline: CashFlow | undefined,
    months: number,
    range: DateRange,
    limit = 5,
): CategoryRow[] => {
    const rows = new Map<string, { current: number; typical: number | null }>();
    const averageable = baseline && months >= 1;

    // Seed the rows from the baseline so typical categories appear on day one.
    if (averageable)
        for (const category of baseline.categories)
            rows.set(category.name, {
                current: 0,
                typical: cents(category.amount / months),
            });

    // Add this month's spending, creating rows for new categories.
    for (const category of current.categories)
        rows.set(category.name, {
            current: category.amount,
            typical:
                rows.get(category.name)?.typical ?? (averageable ? 0 : null),
        });

    // Rank by the larger of the two amounts, then by name for stability.
    const ranked = [...rows]
        .map(([name, row]) => ({ name, ...row }))
        .filter((row) => row.current > 0 || (row.typical ?? 0) > 0)
        .sort(
            (a, b) =>
                Math.max(b.current, b.typical ?? 0) -
                    Math.max(a.current, a.typical ?? 0) ||
                a.name.localeCompare(b.name),
        );

    const link = (name: string) =>
        UNLINKED_CATEGORIES.has(name) ? null : transactionsHref(range, [name]);

    // Return everything when the list is already short enough.
    if (ranked.length <= limit + 1)
        return ranked.map((row) => ({ ...row, href: link(row.name) }));

    // Otherwise fold the remaining categories into a single row.
    const rest = ranked.slice(limit);

    return [
        ...ranked
            .slice(0, limit)
            .map((row) => ({ ...row, href: link(row.name) })),
        {
            name: "Everything else",
            current: cents(rest.reduce((sum, row) => sum + row.current, 0)),
            typical: averageable
                ? cents(rest.reduce((sum, row) => sum + (row.typical ?? 0), 0))
                : null,
            href: null,
        },
    ];
};

export interface SavingsSummary {
    /** The share of incoming money left after spending, from -∞ to 1; null without income. */
    rate: number | null;
    /** Money in less money out across the window. */
    kept: number;
}

/**
 * Calculates the share of incoming money that was not spent.
 *
 * Transfers between accounts are already excluded from the cash flow, so this
 * describes money arriving from outside versus money leaving.
 *
 * @param flow - The cash flow to summarise.
 * @returns The savings rate and the amount kept.
 */
export const savingsSummary = (flow: CashFlow): SavingsSummary => ({
    rate: flow.inflow > 0 ? (flow.inflow - flow.outflow) / flow.inflow : null,
    kept: cents(flow.inflow - flow.outflow),
});

export interface CashBuffer {
    /** Average spending per covered month; null when no spending was recorded. */
    monthlySpending: number | null;
    /** Months of typical spending that cash on hand would cover. */
    months: number | null;
}

/**
 * Estimates how many months of typical spending current cash would cover.
 *
 * @param cash - Positive balances in standalone bank accounts.
 * @param baseline - The baseline cash flow.
 * @param months - The covered baseline months.
 * @returns The monthly spending average and the months covered.
 */
export const cashBuffer = (
    cash: number,
    baseline: CashFlow,
    months: number,
): CashBuffer => {
    // An average over less than a month of history would be misleading.
    if (months < 1 || baseline.outflow <= 0)
        return { monthlySpending: null, months: null };

    const monthlySpending = cents(baseline.outflow / months);

    return { monthlySpending, months: cash / monthlySpending };
};

export interface UpcomingPayments {
    occurrences: PlanOccurrence[];
    /** Same-currency scheduled outgoings in the window. */
    outgoing: number;
    /** Same-currency scheduled income in the window. */
    incoming: number;
    currency: string;
    range: DateRange;
}

/**
 * Lists scheduled income and payments for the next few days.
 *
 * Entries hidden from the bills calendar are hidden here too, so both views
 * agree. Planned dates are not payment confirmations.
 *
 * @param entries - The budget plan's routed entries.
 * @param currency - The plan currency used for totals.
 * @param from - The first civil date to include, usually today.
 * @param days - The number of days to include.
 * @returns The occurrences in date order and their same-currency totals.
 */
export const upcomingPayments = (
    entries: PlanEntry[],
    currency: string,
    from: string,
    days = 14,
): UpcomingPayments => {
    const range = { from, to: addFlowDays(from, days - 1) };
    let occurrences: PlanOccurrence[] = [];

    // Expand every visible schedule into dated occurrences within the window.
    try {
        occurrences = planOccurrences(
            entries.filter((entry) => entry.showInBillsCalendar !== false),
            range.from,
            range.to,
        );
    } catch (error) {
        // An invalid window yields an empty list; any other failure is unexpected.
        if (!(error instanceof RangeError)) throw error;
    }

    // Total only the plan currency; other currencies are listed but never summed in.
    const total = (direction: "income" | "expense") =>
        cents(
            occurrences
                .filter(
                    (row) =>
                        row.entry.direction === direction &&
                        row.entry.currency === currency,
                )
                .reduce((sum, row) => sum + row.entry.amount, 0),
        );

    return {
        occurrences,
        outgoing: total("expense"),
        incoming: total("income"),
        currency,
        range,
    };
};

export type GoalStatus =
    | "complete"
    | "overdue"
    | "behind"
    | "on-track"
    | "unplanned";

export interface GoalOutlook {
    goal: Goal;
    percent: number;
    remaining: number;
    /** Enabled monthly contributions planned for this goal; null when none are planned. */
    monthly: number | null;
    /** The month the target is reached at the planned rate. */
    projected: string | null;
    /** The extra monthly amount needed to meet the target date, when behind. */
    shortfall: number | null;
    status: GoalStatus;
}

/**
 * Projects when a goal will be reached from its planned monthly contributions.
 *
 * @param goal - The goal to assess.
 * @param allocations - The budget plan's resolved savings allocations.
 * @param asOf - Today's civil date.
 * @returns The goal's progress, projection and status.
 */
export const goalOutlook = (
    goal: Goal,
    allocations: ResolvedAllocation[],
    asOf: string,
): GoalOutlook => {
    const progress = goalProgress(goal, asOf);

    // Sum the enabled, valid contributions in the goal's own currency.
    const contributions = allocations.filter(
        (allocation) =>
            allocation.goalId === goal.id &&
            allocation.enabled &&
            allocation.monthlyAmount !== null &&
            allocation.monthlyAmount > 0 &&
            (allocation.currency ?? "AUD") === goal.currency,
    );
    const monthly = contributions.length
        ? cents(
              contributions.reduce(
                  (sum, allocation) => sum + (allocation.monthlyAmount ?? 0),
                  0,
              ),
          )
        : null;
    const base = {
        goal,
        percent: progress.percent,
        remaining: progress.remaining,
        monthly,
    };

    // Completed and overdue goals need no projection.
    if (progress.status !== "active")
        return {
            ...base,
            projected: null,
            shortfall: null,
            status: progress.status === "complete" ? "complete" : "overdue",
        };

    // Without a contribution there is nothing to project from.
    if (!monthly)
        return {
            ...base,
            projected: null,
            shortfall: null,
            status: "unplanned",
        };

    // Project the month in which the remaining amount is covered.
    const monthsNeeded = Math.ceil(progress.remaining / monthly);
    const projected = shiftMonth(`${asOf.slice(0, 7)}-01`, monthsNeeded);

    // A goal without a deadline is on track while it is funded.
    if (!goal.targetDate)
        return { ...base, projected, shortfall: null, status: "on-track" };

    // Compare the projection with the target month.
    const targetMonth = `${goal.targetDate.slice(0, 7)}-01`;

    if (projected <= targetMonth)
        return { ...base, projected, shortfall: null, status: "on-track" };

    // Work out the monthly amount that would meet the target date.
    const monthsLeft = Math.max(
        1,
        (civil(goal.targetDate) - civil(asOf)) / DAY_MS / AVERAGE_MONTH_DAYS,
    );

    return {
        ...base,
        projected,
        shortfall: cents(progress.remaining / monthsLeft - monthly),
        status: "behind",
    };
};

const GOAL_ORDER: Record<GoalStatus, number> = {
    behind: 0,
    overdue: 1,
    unplanned: 2,
    "on-track": 3,
    complete: 4,
};

/**
 * Orders goals so the ones that need attention come first.
 *
 * @param outlooks - The goal outlooks to sort.
 * @returns A new array ordered by status, then target date, then name.
 */
export const rankGoals = (outlooks: GoalOutlook[]): GoalOutlook[] =>
    [...outlooks].sort(
        (a, b) =>
            GOAL_ORDER[a.status] - GOAL_ORDER[b.status] ||
            (a.goal.targetDate ?? "9999").localeCompare(
                b.goal.targetDate ?? "9999",
            ) ||
            a.goal.name.localeCompare(b.goal.name),
    );

export interface DebtRow {
    id: string;
    name: string;
    type: LiabilityKind;
    balance: number;
    rate: number;
    href?: string;
}

export interface DebtSummary {
    rows: DebtRow[];
    total: number;
    /** Balance-weighted average interest rate; null without a balance. */
    weightedRate: number | null;
    /** Simple annual interest at current balances and rates; an estimate only. */
    annualInterest: number;
}

/**
 * Ranks outstanding debts by interest rate.
 *
 * @param liabilities - The liability records.
 * @param currency - The reporting currency.
 * @returns The debts from highest to lowest rate, with totals.
 */
export const debtSummary = (
    liabilities: Liability[],
    currency: string,
): DebtSummary => {
    // Keep same-currency debts with an outstanding balance.
    const rows = liabilities
        .filter(
            (liability) =>
                liability.currency === currency &&
                (liability.effectiveBalance ?? 0) > 0,
        )
        .map((liability) => ({
            id: liability.id,
            name: liability.name,
            type: liability.type,
            balance: liability.effectiveBalance ?? 0,
            rate: liability.interestRate,
            href: liability.href,
        }))
        .sort((a, b) => b.rate - a.rate || b.balance - a.balance);

    const total = cents(rows.reduce((sum, row) => sum + row.balance, 0));
    const weighted = rows.reduce((sum, row) => sum + row.balance * row.rate, 0);

    return {
        rows,
        total,
        weightedRate: total > 0 ? weighted / total : null,
        annualInterest: cents(weighted / 100),
    };
};

/**
 * Counts accounts whose saved balance is older than two days or unavailable.
 *
 * @param accounts - The bank accounts.
 * @param now - The comparison instant.
 * @returns The number of accounts needing a refresh.
 */
export const staleAccountCount = (accounts: BankAccount[], now = Date.now()) =>
    accounts.filter((account) => accountHealth(account, now) !== "recent")
        .length;

export type InsightTone = "attention" | "positive" | "neutral";

export type InsightKind =
    | "bills"
    | "savings"
    | "pace"
    | "category"
    | "goal"
    | "accounts"
    | "peak"
    | "debt";

export interface Insight {
    id: string;
    kind: InsightKind;
    tone: InsightTone;
    title: string;
    detail: string;
    href: string;
    action: string;
}

export interface InsightInput {
    currency: string;
    periods: OverviewPeriods;
    cash: number;
    staleAccounts: number;
    trend: NetWorthTrend | null;
    pace: SpendingPace | null;
    categories: CategoryRow[];
    savings: SavingsSummary | null;
    upcoming: UpcomingPayments | null;
    goals: GoalOutlook[];
    debts: DebtSummary | null;
}

const TONE_ORDER: Record<InsightTone, number> = {
    attention: 0,
    positive: 1,
    neutral: 2,
};

/** Small differences are noise; these floors keep insights meaningful. */
const MIN_PACE_DAY = 7;
const MIN_PACE_BASE = 100;
const MIN_DIFFERENCE = 50;
const MIN_RELATIVE_DIFFERENCE = 0.1;
const HIGH_INTEREST_RATE = 10;

/**
 * Derives the short, prioritised observations shown under "Worth a look".
 *
 * Every insight is a factual statement drawn from saved records and ends in a
 * link to the page where it can be acted on. Matters needing attention are
 * listed before positive news, and positive news before general notes.
 *
 * @param input - The calculated overview figures; unavailable sources are null.
 * @param limit - The maximum number of insights to return.
 * @returns At most `limit` insights in priority order.
 */
export const overviewInsights = (input: InsightInput, limit = 4): Insight[] => {
    const { currency, periods } = input;
    const amount = (value: number) => money(value, currency, true);
    const insights: Insight[] = [];

    // Scheduled outgoings that exceed cash plus expected income need planning now.
    const upcoming = input.upcoming;

    if (
        upcoming &&
        upcoming.outgoing > 0 &&
        upcoming.outgoing > input.cash + upcoming.incoming
    )
        insights.push({
            id: "bills-exceed-cash",
            kind: "bills",
            tone: "attention",
            title: "Upcoming payments exceed your cash",
            detail: `${amount(upcoming.outgoing)} is scheduled over the next 14 days, more than your ${amount(input.cash)} in cash${upcoming.incoming > 0 ? ` and ${amount(upcoming.incoming)} of expected income` : ""}.`,
            href: "/bills",
            action: "Open bills calendar",
        });

    // Spending more than came in across the baseline is the clearest warning sign.
    const savings = input.savings;
    const span = monthSpan(periods.baseline);

    if (savings && savings.kept < 0)
        insights.push({
            id: "savings-negative",
            kind: "savings",
            tone: "attention",
            title: "More went out than came in",
            detail: `Across ${span}, spending exceeded incoming money by ${amount(-savings.kept)}.`,
            href: transactionsHref(periods.baseline),
            action: "Review those months",
        });

    // Compare this month's pace with last month, once a week of timing noise has passed.
    const pace = input.pace;
    const lastMonth = monthName(periods.previous.from);

    if (
        pace &&
        pace.day >= MIN_PACE_DAY &&
        pace.previousToDate >= MIN_PACE_BASE
    ) {
        const gap = Math.abs(pace.difference);
        const meaningful =
            gap >= MIN_DIFFERENCE &&
            gap / pace.previousToDate >= MIN_RELATIVE_DIFFERENCE;

        if (meaningful && pace.difference > 0)
            insights.push({
                id: "pace-ahead",
                kind: "pace",
                tone: "attention",
                title: "Spending is ahead of last month",
                detail: `${amount(pace.spent)} so far, ${amount(gap)} more than by the same day in ${lastMonth}.`,
                href: transactionsHref(periods.current),
                action: "See this month’s spending",
            });
        else if (meaningful)
            insights.push({
                id: "pace-behind",
                kind: "pace",
                tone: "positive",
                title: "Spending is below last month’s pace",
                detail: `${amount(pace.spent)} so far, ${amount(gap)} less than by the same day in ${lastMonth}.`,
                href: transactionsHref(periods.current),
                action: "See this month’s spending",
            });
    }

    // Surface the single category furthest above its typical month.
    const overshoot = input.categories
        .filter(
            (row) =>
                row.href &&
                row.typical !== null &&
                row.typical > 0 &&
                row.current - row.typical >=
                    Math.max(MIN_DIFFERENCE, row.typical * 0.15),
        )
        .sort(
            (a, b) =>
                b.current - (b.typical ?? 0) - (a.current - (a.typical ?? 0)),
        )[0];

    if (overshoot?.href)
        insights.push({
            id: `category-${overshoot.name}`,
            kind: "category",
            tone: "attention",
            title: `${overshoot.name} is above a typical month`,
            detail: `${amount(overshoot.current)} so far this month, against about ${amount(overshoot.typical ?? 0)} in a typical month.`,
            href: overshoot.href,
            action: `See ${overshoot.name.toLocaleLowerCase("en-AU")} transactions`,
        });

    // Flag the first goal that is behind schedule at its planned contribution.
    const behind = input.goals.find((row) => row.status === "behind");

    if (behind?.projected && behind.goal.targetDate)
        insights.push({
            id: `goal-behind-${behind.goal.id}`,
            kind: "goal",
            tone: "attention",
            title: `${behind.goal.name} is behind schedule`,
            detail: `At ${amount(behind.monthly ?? 0)} a month it is reached in ${monthYear(behind.projected)}, after its ${monthYear(behind.goal.targetDate)} target.${behind.shortfall ? ` About ${amount(behind.shortfall)} more a month would close the gap.` : ""}`,
            href: behind.goal.href ?? "/goals",
            action: "Review goal",
        });

    // Out-of-date balances undermine every other figure on the page.
    if (input.staleAccounts > 0)
        insights.push({
            id: "accounts-stale",
            kind: "accounts",
            tone: "attention",
            title:
                input.staleAccounts === 1
                    ? "One balance may be out of date"
                    : `${input.staleAccounts} balances may be out of date`,
            detail: "These accounts have not reported a balance in the last two days, so totals may not reflect today.",
            href: "/accounts",
            action: "Review accounts",
        });

    // Celebrate a strong savings rate across the baseline.
    if (savings?.rate && savings.rate >= 0.2)
        insights.push({
            id: "savings-strong",
            kind: "savings",
            tone: "positive",
            title: `You kept ${percent(savings.rate * 100, 0)} of what came in`,
            detail: `Across ${span}, ${amount(savings.kept)} was left after spending.`,
            href: transactionsHref(periods.baseline),
            action: "See where it went",
        });

    // Note a goal that is nearly complete.
    const nearly = input.goals.find(
        (row) =>
            row.status !== "complete" &&
            row.status !== "overdue" &&
            row.percent >= 90,
    );

    if (nearly)
        insights.push({
            id: `goal-nearly-${nearly.goal.id}`,
            kind: "goal",
            tone: "positive",
            title: `${nearly.goal.name} is nearly there`,
            detail: `${percent(nearly.percent, 0)} saved, with ${money(nearly.remaining, nearly.goal.currency, true)} to go.`,
            href: nearly.goal.href ?? "/goals",
            action: "View goal",
        });

    // Mark a new high in recorded net worth.
    const trend = input.trend;

    if (trend?.latestIsPeak && trend.change && trend.change.amount > 0)
        insights.push({
            id: "net-worth-peak",
            kind: "peak",
            tone: "positive",
            title: "Net worth is at its highest recorded level",
            detail: `Up ${amount(trend.change.amount)} since your first complete snapshot on ${dateLabel(trend.change.from)}, including any deposits and withdrawals.`,
            href: "/history",
            action: "View history",
        });

    // Point out an expensive debt, which is where an extra repayment saves the most interest.
    const costly = input.debts?.rows.find(
        (row) => row.rate >= HIGH_INTEREST_RATE,
    );

    if (costly) {
        const yearly = amount((costly.balance * costly.rate) / 100);
        const others = (input.debts?.rows.length ?? 0) > 1;

        insights.push({
            id: `debt-${costly.id}`,
            kind: "debt",
            tone: "neutral",
            title: others
                ? `${costly.name} has your highest interest rate`
                : `${costly.name} carries a high interest rate`,
            detail: `${percent(costly.rate, 2)} a year on ${amount(costly.balance)}, or roughly ${yearly} a year in interest.${others ? " An extra repayment here saves more interest than the same amount on your other debts." : ""}`,
            href: costly.href ?? "/liabilities",
            action: "View debt",
        });
    }

    // Keep the declared priority within each tone, then cap the list.
    return insights
        .map((insight, index) => ({ insight, index }))
        .sort(
            (a, b) =>
                TONE_ORDER[a.insight.tone] - TONE_ORDER[b.insight.tone] ||
                a.index - b.index,
        )
        .slice(0, limit)
        .map(({ insight }) => insight);
};
