import {
    aggregateCashFlow,
    type CashFlow,
    type FlowEntry,
} from "@repo/database/transactions/cash-flow";
import type { ResolvedAllocation } from "@repo/shared/budget/allocation-types";
import type { PlanEntry } from "@repo/shared/budget/types";
import { describe, expect, it } from "vitest";

import {
    balanceSheet,
    cashBuffer,
    categoryComparison,
    coveredMonths,
    debtSummary,
    goalOutlook,
    monthSpan,
    netWorthTrend,
    overviewInsights,
    overviewPeriods,
    rankGoals,
    savingsSummary,
    spendingPace,
    upcomingPayments,
} from "./overview";
import type {
    Asset,
    BankAccount,
    Goal,
    Holding,
    Liability,
    Snapshot,
    SuperAccount,
} from "./types";

const coverage: CashFlow["coverage"] = {
    transfers: 0,
    ignored: 0,
    unavailable: 0,
    excludedCurrencies: [],
    excludedCurrencyCount: 0,
    latestObservation: null,
};

/** Build a cash flow through the production aggregator so fixtures match real reads. */
const flow = (from: string, to: string, entries: FlowEntry[]): CashFlow =>
    aggregateCashFlow(
        entries,
        { from, to, account: "", search: "" },
        coverage,
        "AUD",
    );

const spend = (date: string, dollars: number, category = "Groceries") => ({
    date,
    cents: -Math.round(dollars * 100),
    category,
    source: "other" as const,
});

const earn = (date: string, dollars: number) => ({
    date,
    cents: Math.round(dollars * 100),
    category: "",
    source: "employment" as const,
});

const snapshot = (
    date: string,
    assets: number,
    overrides: Partial<Snapshot> = {},
): Snapshot => ({
    id: date,
    date,
    currency: "AUD",
    assets,
    liabilities: 0,
    super: 0,
    excludedCurrencies: [],
    incomplete: false,
    ...overrides,
});

const account = (overrides: Partial<BankAccount> = {}): BankAccount => ({
    id: "everyday",
    name: "Everyday",
    currency: "AUD",
    type: "transaction",
    number: null,
    balance: 1000,
    institution: "Bank",
    freshness: "fresh",
    observedAt: new Date().toISOString(),
    ...overrides,
});

const liability = (overrides: Partial<Liability> = {}): Liability => ({
    id: "loan",
    name: "Home loan",
    type: "mortgage",
    currency: "AUD",
    startBalance: 500_000,
    currentBalance: 400_000,
    interestRate: 6,
    minimumPayment: 2500,
    frequency: "month",
    linkedAccountId: null,
    balanceSource: "manual",
    effectiveBalance: 400_000,
    bankObservedAt: null,
    bankFreshness: null,
    ...overrides,
});

const goal = (overrides: Partial<Goal> = {}): Goal => ({
    id: "holiday",
    name: "Holiday",
    currency: "AUD",
    targetAmount: 6000,
    savedAmount: 3000,
    targetDate: "2027-06-30",
    ...overrides,
});

const allocation = (
    overrides: Partial<ResolvedAllocation> = {},
): ResolvedAllocation => ({
    id: "allocation",
    name: "Holiday savings",
    preset: "holiday",
    mode: "fixed",
    amount: 500,
    accountId: null,
    goalId: "holiday",
    enabled: true,
    currency: "AUD",
    monthlyAmount: 500,
    issue: null,
    goalName: "Holiday",
    goalRemaining: 3000,
    ...overrides,
});

describe("overview periods", () => {
    it("uses the Perth calendar and three complete baseline months", () => {
        // 18:00 UTC on 31 October is already 1 November in Perth.
        const periods = overviewPeriods(new Date("2026-10-31T18:00:00Z"));

        expect(periods.today).toBe("2026-11-01");
        expect(periods.current).toEqual({
            from: "2026-11-01",
            to: "2026-11-01",
        });
        expect(periods.previous).toEqual({
            from: "2026-10-01",
            to: "2026-10-31",
        });
        expect(periods.baseline).toEqual({
            from: "2026-08-01",
            to: "2026-10-31",
            months: 3,
        });
        expect(monthSpan(periods.baseline)).toBe("Aug–Oct");
    });

    it("crosses a year boundary without losing a month", () => {
        const periods = overviewPeriods(new Date("2027-01-15T04:00:00Z"));

        expect(periods.previous.from).toBe("2026-12-01");
        expect(periods.baseline.from).toBe("2026-10-01");
    });
});

describe("net-worth trend", () => {
    const history = [
        snapshot("2026-06-01", 100),
        snapshot("2026-10-01", 140),
        snapshot("2026-10-25", 999, { currency: "NZD" }),
        snapshot("2026-11-01", 150),
    ];

    it("measures change across complete, same-currency snapshots in the window", () => {
        const trend = netWorthTrend(history, "1m", "AUD");

        expect(trend.points.map((point) => point.date)).toEqual([
            "2026-10-01",
            "2026-11-01",
        ]);
        expect(trend.change).toMatchObject({ amount: 10, from: "2026-10-01" });
        expect(trend.change?.percent).toBeCloseTo(7.142857);
        expect(trend.latestIsPeak).toBe(true);
    });

    it("leaves the change empty for a single observation and avoids dividing by zero", () => {
        expect(
            netWorthTrend([snapshot("2026-11-01", 5)], "all", "AUD").change,
        ).toBeNull();
        expect(
            netWorthTrend(
                [snapshot("2026-10-01", 0), snapshot("2026-11-01", 5)],
                "all",
                "AUD",
            ).change?.percent,
        ).toBeNull();
    });

    it("keeps saved totals visible when both daily snapshots have older or missing values", () => {
        const trend = netWorthTrend(
            [
                snapshot("2026-11-05", 120, { incomplete: true }),
                snapshot("2026-11-04", 100, { incomplete: true }),
            ],
            "3m",
            "AUD",
        );

        expect(trend.points.map((point) => [point.date, point.value])).toEqual([
            ["2026-11-04", 100],
            ["2026-11-05", 120],
        ]);
        expect(trend.points.every((point) => point.incomplete)).toBe(true);
        expect(trend.incomplete).toBe(true);
        expect(trend.change).toBeNull();
        expect(trend.latestIsPeak).toBe(false);
    });

    it("does not report a gain or loss across a period containing incomplete totals", () => {
        const trend = netWorthTrend(
            [...history, snapshot("2026-10-20", 1, { incomplete: true })],
            "1m",
            "AUD",
        );

        expect(trend.points.map((point) => point.date)).toEqual([
            "2026-10-01",
            "2026-10-20",
            "2026-11-01",
        ]);
        expect(trend.change).toBeNull();
        expect(trend.latestIsPeak).toBe(false);
    });

    it("anchors the period to the latest saved date even when its total is incomplete", () => {
        const trend = netWorthTrend(
            [
                snapshot("2026-01-01", 100),
                snapshot("2026-11-04", 120),
                snapshot("2026-11-05", 130, { incomplete: true }),
                snapshot("2026-12-01", 999, { currency: "USD" }),
                snapshot("invalid", 999),
                snapshot("2026-11-06", Number.NaN),
            ],
            "1m",
            "AUD",
        );

        expect(trend.points.map((point) => point.date)).toEqual([
            "2026-11-04",
            "2026-11-05",
        ]);
        expect(trend.incomplete).toBe(true);
    });

    it("allows complete period comparisons when incomplete records are outside the window", () => {
        const trend = netWorthTrend(
            [
                snapshot("2026-01-01", 1, { incomplete: true }),
                snapshot("2026-11-04", 100),
                snapshot("2026-11-05", 120),
            ],
            "1m",
            "AUD",
        );

        expect(trend.incomplete).toBe(false);
        expect(trend.change?.amount).toBe(20);
        expect(trend.latestIsPeak).toBe(false);
    });
});

describe("balance sheet", () => {
    it("mirrors the summary rules for linked, overdrawn and foreign records", () => {
        const sheet = balanceSheet(
            {
                accounts: [
                    account(),
                    account({ id: "card", type: "credit_card", balance: -250 }),
                    account({ id: "offset", balance: 2000 }),
                    account({ id: "usd", currency: "USD", balance: 9000 }),
                    account({ id: "credit", type: "credit_card", balance: 40 }),
                ],
                liabilities: [
                    liability({ linkedAccountId: "offset" }),
                    liability({
                        id: "visa",
                        name: "Visa",
                        type: "credit",
                        balanceSource: "bank",
                        linkedAccountId: "credit",
                        effectiveBalance: 0,
                        interestRate: 20.99,
                    }),
                ],
                holdings: [
                    {
                        id: "vas",
                        symbol: "VAS",
                        name: "Vanguard",
                        type: "etf",
                        currency: "AUD",
                        units: 10,
                        currentPrice: 100,
                        priceDate: "2026-11-01",
                    } satisfies Holding,
                ],
                superAccounts: [
                    {
                        id: "super",
                        name: "Super",
                        currency: "AUD",
                        balance: 50_000,
                        balanceDate: "2026-10-01",
                    } satisfies SuperAccount,
                ],
                assets: [
                    {
                        id: "home",
                        kind: "property",
                        name: "Home",
                        currency: "AUD",
                        purchaseValue: 500_000,
                        currentValue: 650_000,
                        valuationDate: "2026-10-01",
                        liabilityIds: [],
                        isPrimaryResidence: true,
                    } satisfies Asset,
                ],
            },
            "AUD",
        );

        // Linked offset balances are counted through the loan; credit balances count as cash.
        expect(sheet.cash).toBe(1040);
        expect(sheet.own.map((part) => part.key)).toEqual([
            "cash",
            "investments",
            "super",
            "property",
        ]);
        expect(sheet.ownTotal).toBe(1040 + 1000 + 50_000 + 650_000);
        expect(sheet.owe).toEqual([
            { key: "mortgage", label: "Home loans", amount: 400_000 },
            { key: "credit", label: "Credit cards", amount: 250 },
        ]);
        expect(sheet.oweTotal).toBe(400_250);
    });
});

describe("spending pace", () => {
    const current = flow("2026-11-01", "2026-11-03", [
        spend("2026-11-01", 100),
        spend("2026-11-03", 50.1),
    ]);
    const previous = flow("2026-10-01", "2026-10-31", [
        spend("2026-10-02", 80),
        spend("2026-10-03", 20.05),
        spend("2026-10-20", 400),
    ]);

    it("compares cumulative spending at the same day of the month", () => {
        const pace = spendingPace(current, previous, "2026-11-03");

        expect(pace).toMatchObject({
            day: 3,
            spent: 150.1,
            previousToDate: 100.05,
            previousTotal: 500.05,
            difference: 50.05,
            projected: 550.1,
        });
        expect(pace?.points).toHaveLength(31);
        expect(pace?.points[2]).toEqual({
            day: 3,
            current: 150.1,
            previous: 100.05,
        });
        expect(pace?.points[3]?.current).toBeNull();
        expect(pace?.points[30]?.previous).toBe(500.05);
    });

    it("declines to align weekly buckets by day", () => {
        const weekly = flow("2026-08-01", "2026-10-31", []);

        expect(spendingPace(weekly, previous, "2026-11-03")).toBeNull();
    });
});

describe("typical months", () => {
    const baseline = flow("2026-08-01", "2026-10-31", [
        earn("2026-08-15", 6000),
        spend("2026-08-16", 900, "Groceries"),
        spend("2026-09-16", 900, "Groceries"),
        spend("2026-10-16", 900, "Groceries"),
        spend("2026-09-01", 300, "Dining"),
        earn("2026-10-15", 3000),
    ]);

    it("averages over the months that contain activity", () => {
        // Activity starts in the weekly bucket beginning Monday 10 August.
        expect(coveredMonths(baseline, 3)).toBe(2.7);
        expect(coveredMonths(flow("2026-08-01", "2026-10-31", []), 3)).toBe(0);
    });

    it("ranks categories by the larger of this month and a typical month", () => {
        const current = flow("2026-11-01", "2026-11-03", [
            spend("2026-11-02", 450, "Dining"),
            spend("2026-11-02", 10, "Coffee"),
        ]);
        const rows = categoryComparison(current, baseline, 3, current);

        // Groceries leads on its typical month even though nothing is spent yet.
        expect(rows.map((row) => [row.name, row.current, row.typical])).toEqual(
            [
                ["Groceries", 0, 900],
                ["Dining", 450, 100],
                ["Coffee", 10, 0],
            ],
        );
        expect(rows[0]?.href).toContain("categories=Groceries");
    });

    it("folds the tail into one row and omits typical values without history", () => {
        const current = flow(
            "2026-11-01",
            "2026-11-03",
            ["A", "B", "C", "D"].map((name, index) =>
                spend("2026-11-02", 10 - index, name),
            ),
        );
        const rows = categoryComparison(current, undefined, 0, current, 2);

        expect(rows.map((row) => row.name)).toEqual([
            "A",
            "B",
            "Everything else",
        ]);
        expect(rows[2]).toMatchObject({
            current: 15,
            typical: null,
            href: null,
        });
    });

    it("summarises savings and the months that cash would cover", () => {
        expect(savingsSummary(baseline)).toEqual({
            rate: (9000 - 3000) / 9000,
            kept: 6000,
        });
        expect(cashBuffer(6000, baseline, 3)).toEqual({
            monthlySpending: 1000,
            months: 6,
        });
        expect(cashBuffer(6000, baseline, 0.5)).toEqual({
            monthlySpending: null,
            months: null,
        });
    });
});

describe("upcoming payments", () => {
    const entry = (overrides: Partial<PlanEntry>): PlanEntry => ({
        id: "rent",
        sourceId: "rent",
        source: "budget",
        name: "Rent",
        detail: "",
        href: "/budget/rent",
        direction: "expense",
        currency: "AUD",
        amount: 2000,
        frequency: "month",
        monthlyAmount: 2000,
        startDate: null,
        endDate: null,
        active: true,
        schedule: {
            kind: "monthly",
            anchor: "2026-10-05",
            months: 1,
            days: [5],
        },
        issue: null,
        ...overrides,
    });

    it("totals the plan currency and respects the calendar visibility setting", () => {
        const upcoming = upcomingPayments(
            [
                entry({}),
                entry({
                    id: "salary",
                    name: "Salary",
                    direction: "income",
                    amount: 3000,
                    schedule: {
                        kind: "interval",
                        anchor: "2026-11-06",
                        days: 14,
                    },
                }),
                entry({ id: "hidden", showInBillsCalendar: false }),
                entry({ id: "usd", currency: "USD", amount: 99 }),
            ],
            "AUD",
            "2026-11-02",
        );

        expect(upcoming.range).toEqual({
            from: "2026-11-02",
            to: "2026-11-15",
        });
        expect(upcoming.occurrences.map((row) => row.entry.id)).toEqual([
            "rent",
            "usd",
            "salary",
        ]);
        expect(upcoming.outgoing).toBe(2000);
        expect(upcoming.incoming).toBe(3000);
    });
});

describe("goal outlook", () => {
    it("projects funded goals and measures the monthly shortfall", () => {
        expect(goalOutlook(goal(), [allocation()], "2026-11-02")).toMatchObject(
            {
                status: "on-track",
                monthly: 500,
                projected: "2027-05-01",
            },
        );

        const behind = goalOutlook(
            goal({ targetDate: "2027-02-28" }),
            [allocation()],
            "2026-11-02",
        );

        expect(behind.status).toBe("behind");
        expect(behind.shortfall).toBeGreaterThan(0);
    });

    it("distinguishes unplanned, complete and overdue goals", () => {
        expect(
            goalOutlook(goal(), [allocation({ enabled: false })], "2026-11-02")
                .status,
        ).toBe("unplanned");
        expect(
            goalOutlook(goal({ savedAmount: 6000 }), [], "2026-11-02").status,
        ).toBe("complete");
        expect(
            goalOutlook(goal({ targetDate: "2026-10-01" }), [], "2026-11-02")
                .status,
        ).toBe("overdue");
    });

    it("orders goals needing attention first", () => {
        const ranked = rankGoals([
            goalOutlook(goal({ id: "a", savedAmount: 6000 }), [], "2026-11-02"),
            goalOutlook(
                goal({ id: "b", targetDate: "2027-01-31" }),
                [allocation({ goalId: "b" })],
                "2026-11-02",
            ),
        ]);

        expect(ranked.map((row) => row.goal.id)).toEqual(["b", "a"]);
    });
});

describe("insights", () => {
    const periods = overviewPeriods(new Date("2026-11-12T04:00:00Z"));
    const base = {
        currency: "AUD",
        periods,
        cash: 5000,
        staleAccounts: 0,
        trend: null,
        pace: null,
        categories: [],
        savings: null,
        upcoming: null,
        goals: [],
        debts: null,
    };

    it("lists matters needing attention before good news and caps the list", () => {
        const insights = overviewInsights(
            {
                ...base,
                staleAccounts: 2,
                savings: { rate: 0.3, kept: 3000 },
                debts: debtSummary(
                    [
                        liability(),
                        liability({
                            id: "visa",
                            name: "Visa",
                            type: "credit",
                            effectiveBalance: 2000,
                            interestRate: 20.99,
                        }),
                    ],
                    "AUD",
                ),
                upcoming: {
                    occurrences: [],
                    outgoing: 9000,
                    incoming: 1000,
                    currency: "AUD",
                    range: { from: "2026-11-12", to: "2026-11-25" },
                },
            },
            3,
        );

        expect(insights.map((insight) => insight.id)).toEqual([
            "bills-exceed-cash",
            "accounts-stale",
            "savings-strong",
        ]);
        expect(insights[0]?.detail).toContain("$9,000");
    });

    it("waits for a week of the month before comparing spending pace", () => {
        const pace = {
            points: [],
            day: 3,
            spent: 900,
            previousToDate: 400,
            previousTotal: 4000,
            difference: 500,
            projected: 4500,
        };

        expect(overviewInsights({ ...base, pace })).toEqual([]);
        expect(
            overviewInsights({ ...base, pace: { ...pace, day: 12 } })[0],
        ).toMatchObject({ id: "pace-ahead", tone: "attention" });
    });

    it("explains the cost of the highest-rate debt only when it is high", () => {
        const debts = debtSummary([liability()], "AUD");

        expect(overviewInsights({ ...base, debts })).toEqual([]);
        expect(debts.annualInterest).toBe(24_000);
        expect(debts.weightedRate).toBe(6);
    });
});
