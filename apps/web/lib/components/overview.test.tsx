import {
    aggregateCashFlow,
    type CashFlow,
    type CashFlowFilters,
    type FlowEntry,
} from "@repo/database/transactions/cash-flow";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import { AccountsGlance } from "../../app/components/wealth/overview/accounts-glance";
import { OverviewActions } from "../../app/components/wealth/overview/actions";
import { OverviewNotice } from "../../app/components/wealth/overview/data-notice";
import { OverviewContent } from "../../app/components/wealth/overview/overview-content";
import { OverviewProvider } from "../../app/components/wealth/overview/overview-provider";
import { WealthDistribution } from "../../app/components/wealth/overview/wealth-distribution";
import { money } from "../wealth/format";
import type { BalanceSheet } from "../wealth/overview";
import type { WealthState, WealthSummary } from "../wealth/types";

const mocks = vi.hoisted(() => ({
    wealth: vi.fn(),
    save: vi.fn(),
    refetch: vi.fn(),
    flow: vi.fn(),
    plan: vi.fn(),
    recent: vi.fn(),
    calendar: vi.fn(),
}));
vi.mock("@/lib/wealth/client", () => ({
    useWealth: mocks.wealth,
    useWealthCommand: () => mocks.save,
}));
vi.mock("@/app/context/user/use-user", () => ({
    useUser: () => ({ user: { name: "Test user" } }),
}));
vi.mock("@/lib/transactions/client", () => ({
    useCashFlow: mocks.flow,
    useTransactions: mocks.recent.mockReturnValue({
        data: { transactions: [] },
        error: null,
        isFetching: false,
        refetch: mocks.refetch,
    }),
}));
vi.mock("@/lib/wealth/budget-plan", () => ({ useBudgetPlan: mocks.plan }));
vi.mock("@/lib/wealth/calendar-preferences", () => ({
    useCalendarPreferences: mocks.calendar.mockReturnValue({
        data: { startMonth: 7, startDay: 1, timeZone: "Australia/Perth" },
        error: null,
        isFetching: false,
        refetch: mocks.refetch,
    }),
}));
// Text morphing requires browser layout. The dedicated net-worth animation suite covers motion.
vi.mock("torph/react", () => ({
    TextMorph: ({ children }: { children: ReactNode }) => (
        <span>{children}</span>
    ),
}));
vi.mock("next/dynamic", () => ({
    default: () => () => <div data-chart="true" />,
}));
vi.mock("@/env", () => ({ env: {} }));

const summary: WealthSummary = {
    assets: 100,
    super: 50,
    liabilities: 20,
    netWorth: 130,
    investable: 100,
    excludedCurrencies: ["USD"],
    incomplete: true,
    missingBalances: 1,
};

const coverage: CashFlow["coverage"] = {
    transfers: 0,
    ignored: 0,
    unavailable: 0,
    excludedCurrencies: [],
    excludedCurrencyCount: 0,
    latestObservation: null,
};

/** Build fixtures through the production aggregator so they match real reads. */
const flow = (from: string, to: string, entries: FlowEntry[]): CashFlow =>
    aggregateCashFlow(entries, { from, to, account: "", search: "" }, coverage);

const spend = (date: string, dollars: number, category: string) => ({
    date,
    cents: -dollars * 100,
    category,
    source: "other" as const,
});

const flows: Record<string, CashFlow> = {
    "2026-11-01": flow("2026-11-01", "2026-11-12", [
        spend("2026-11-03", 900, "Dining out"),
        spend("2026-11-04", 300, "Groceries"),
    ]),
    "2026-10-01": flow("2026-10-01", "2026-10-31", [
        spend("2026-10-05", 400, "Groceries"),
        spend("2026-10-20", 400, "Groceries"),
    ]),
    "2026-08-01": flow("2026-08-01", "2026-10-31", [
        {
            date: "2026-08-01",
            cents: 1_500_000,
            category: "",
            source: "employment",
        },
        spend("2026-08-10", 2400, "Groceries"),
        spend("2026-09-10", 600, "Dining out"),
    ]),
};

const wealth = (overrides: Partial<WealthState> = {}): WealthState => {
    const page = { page: 1, limit: 100, total: 0, hasMore: false };

    return {
        assets: [],
        liabilities: [
            {
                id: "home",
                name: "Home loan",
                type: "mortgage",
                currency: "AUD",
                startBalance: 500_000,
                currentBalance: 400_000,
                interestRate: 6.1,
                minimumPayment: 2500,
                frequency: "month",
                linkedAccountId: null,
                balanceSource: "manual",
                effectiveBalance: 400_000,
                bankObservedAt: null,
                bankFreshness: null,
            },
            {
                id: "visa",
                name: "Visa",
                type: "credit",
                currency: "AUD",
                startBalance: 0,
                currentBalance: 2000,
                interestRate: 20.99,
                minimumPayment: 60,
                frequency: "month",
                linkedAccountId: null,
                balanceSource: "manual",
                effectiveBalance: 2000,
                bankObservedAt: null,
                bankFreshness: null,
            },
        ],
        accounts: [
            {
                id: "everyday",
                name: "Everyday",
                currency: "AUD",
                type: "transaction",
                number: null,
                balance: 1500,
                institution: "Bank",
                freshness: "fresh",
                observedAt: "2026-11-12T01:00:00Z",
            },
        ],
        budgets: [],
        holdings: [],
        trades: [],
        dividends: [],
        superAccounts: [],
        superContributions: [],
        goals: [],
        snapshots: [
            {
                id: "a",
                date: "2026-09-01",
                currency: "AUD",
                assets: 1000,
                liabilities: 400,
                super: 0,
                excludedCurrencies: [],
                incomplete: false,
            },
            {
                id: "b",
                date: "2026-11-11",
                currency: "AUD",
                assets: 1500,
                liabilities: 400,
                super: 0,
                excludedCurrencies: [],
                incomplete: false,
            },
        ],
        liabilityPayments: [],
        valuations: [],
        planning: {
            annualIncome: 0,
            annualExpenses: 0,
            retirementAge: 60,
            currentAge: 30,
            expectedReturn: 7,
            inflation: 2.5,
            withdrawalRate: 4,
            includeSuper: false,
        },
        reportingCurrency: "AUD",
        summary: {
            ...summary,
            assets: 1500,
            super: 0,
            liabilities: 402_000,
            netWorth: -400_500,
            excludedCurrencies: [],
            incomplete: false,
            missingBalances: 0,
        },
        pagination: Object.fromEntries(
            [
                "assets",
                "liabilities",
                "accounts",
                "budgets",
                "holdings",
                "trades",
                "dividends",
                "superAccounts",
                "superContributions",
                "goals",
                "snapshots",
                "liabilityPayments",
                "valuations",
            ].map((key) => [key, page]),
        ) as WealthState["pagination"],
        ...overrides,
    };
};

const plan: AllocationPlan = {
    asOf: "2026-11-12",
    currency: "AUD",
    monthlyIncome: 5000,
    monthlyExpenses: 4000,
    annualIncome: 60_000,
    annualExpenses: 48_000,
    monthlyAvailable: 1000,
    incomplete: false,
    excludedCurrencies: [],
    entries: [
        {
            id: "rent",
            sourceId: "rent",
            source: "budget",
            name: "Rent",
            detail: "",
            href: "/budget/rent",
            direction: "expense",
            currency: "AUD",
            amount: 2600,
            frequency: "month",
            monthlyAmount: 2600,
            startDate: null,
            endDate: null,
            active: true,
            schedule: {
                kind: "monthly",
                anchor: "2026-10-14",
                months: 1,
                days: [14],
            },
            issue: null,
            category: "Housing",
            merchant: "",
            accountId: null,
            fundingSourceKey: null,
        },
    ],
    accounts: [],
    goals: [
        {
            id: "holiday",
            href: "/goals/holiday",
            name: "Holiday",
            currency: "AUD",
            targetAmount: 6000,
            savedAmount: 3000,
            targetDate: "2027-01-31",
        },
    ],
    allocations: [
        {
            id: "holiday-allocation",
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
        },
    ],
    monthlySavings: 500,
    monthlyUnallocated: 500,
};

let root: Root, container: HTMLDivElement, cache: QueryClient;
beforeAll(() => {
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            addEventListener() {},
            removeEventListener() {},
        }),
    });
});
beforeEach(() => {
    // Fix the date only, so React's scheduler keeps its real timers.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-12T04:00:00Z"));
    mocks.save.mockReset().mockResolvedValue(undefined);
    mocks.refetch.mockReset().mockResolvedValue(undefined);
    mocks.wealth.mockReset().mockReturnValue({
        data: { summary },
        error: null,
        refetch: mocks.refetch,
        isFetching: false,
    });
    mocks.flow.mockReset().mockImplementation((filters: CashFlowFilters) => ({
        data: flows[filters.from],
        error: null,
        refetch: mocks.refetch,
        isFetching: false,
    }));
    mocks.plan.mockReset().mockReturnValue({
        data: plan,
        error: null,
        refetch: mocks.refetch,
        isFetching: false,
    });
    cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    cache.clear();
    vi.useRealTimers();
});

/**
 * Finds a button by its visible label.
 *
 * @param label - The button's trimmed text.
 * @returns The button element.
 * @throws {Error} When no matching button is rendered.
 */
const button = (label: string): HTMLButtonElement => {
    const result = [...document.querySelectorAll("button")].find(
        (node) => node.textContent?.trim() === label,
    );

    if (!result) throw new Error(`Missing ${label}`);

    return result;
};

/**
 * Finds the section whose heading matches a title.
 *
 * @param title - The section heading text.
 * @returns The section containing that heading.
 * @throws When the dashboard has no section with that heading.
 */
const section = (title: string): HTMLElement => {
    const heading = [...container.querySelectorAll("h2")].find(
        (node) => node.textContent === title,
    );
    const panel = heading?.closest("section");
    if (!panel) throw new Error(`Missing dashboard section: ${title}`);

    return panel;
};

/** Renders the dashboard with the configured hook mocks. */
const renderOverview = async () =>
    act(async () =>
        root.render(
            <QueryClientProvider client={cache}>
                <OverviewProvider>
                    <OverviewContent />
                </OverviewProvider>
            </QueryClientProvider>,
        ),
    );

describe("overview totals", () => {
    it("ranks the bar and legend together without reordering the shared balance sheet", async () => {
        const sheet: BalanceSheet = {
            own: [
                { key: "cash", label: "Cash", amount: 100 },
                { key: "property", label: "Property", amount: 400 },
            ],
            owe: [],
            ownTotal: 500,
            oweTotal: 0,
            cash: 100,
        };
        Object.freeze(sheet.own);

        await act(async () =>
            root.render(<WealthDistribution sheet={sheet} currency="AUD" />),
        );

        expect(
            [...container.querySelectorAll("dt")].map(
                (term) => term.textContent,
            ),
        ).toEqual(["Property", "Cash"]);
        expect(
            container.querySelector('[role="img"]')?.getAttribute("aria-label"),
        ).toBe("What you own: Property $400 (80%), Cash $100 (20%)");
        expect(
            container.querySelector("[data-group]")?.getAttribute("data-group"),
        ).toBe("property");
        expect(sheet.own.map((part) => part.key)).toEqual(["cash", "property"]);
    });

    it("keeps unavailable balances distinct from zero and labels incomplete totals", async () => {
        await act(async () =>
            root.render(
                <>
                    <OverviewNotice summary={summary} currency="AUD" />
                    <AccountsGlance
                        title={<h2>Accounts at a glance</h2>}
                        actions={null}
                        total={1}
                        accounts={[
                            {
                                id: "unknown",
                                name: "Unknown balance",
                                currency: "AUD",
                                type: "savings",
                                number: null,
                                balance: null,
                                institution: null,
                                freshness: null,
                                observedAt: null,
                            },
                        ]}
                    />
                </>,
            ),
        );
        expect(container.textContent).toContain(
            "1 account balance is unavailable",
        );
        expect(container.textContent).toContain(
            "Balances in USD are excluded from AUD totals",
        );
        expect(container.querySelector("tbody")?.textContent).toContain(
            "Not available",
        );
        expect(container.querySelector("tbody")?.textContent).not.toContain(
            "$0.00",
        );
    });

    it("refreshes wealth, bank activity and the plan without offering manual snapshots", async () => {
        const invalidate = vi.spyOn(cache, "invalidateQueries");
        await act(async () =>
            root.render(
                <QueryClientProvider client={cache}>
                    <OverviewProvider>
                        <OverviewActions />
                    </OverviewProvider>
                </QueryClientProvider>,
            ),
        );
        expect(mocks.wealth).toHaveBeenCalledOnce();
        await act(async () => button("Refresh").click());
        expect(mocks.refetch).toHaveBeenCalledOnce();
        expect(invalidate).toHaveBeenCalledWith({
            queryKey: ["transactions", "insights"],
        });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["budget-plan"] });
        expect(container.textContent).not.toContain("Record snapshot");
        expect(mocks.save).not.toHaveBeenCalled();
    });
});

describe("overview dashboard", () => {
    beforeEach(() => {
        mocks.wealth.mockReturnValue({
            data: wealth(),
            error: null,
            refetch: mocks.refetch,
            isFetching: false,
        });
    });

    it("starts recent transactions and calendar preferences while wealth is still loading", async () => {
        mocks.wealth.mockReturnValue({
            data: undefined,
            error: null,
            refetch: mocks.refetch,
            isFetching: true,
        });

        await renderOverview();

        expect(mocks.recent).toHaveBeenCalledWith({
            from: "2026-10-29",
            to: "2026-11-12",
        });
        expect(mocks.calendar).toHaveBeenCalled();
        expect(
            container.querySelector(
                '[aria-label="Loading financial information"]',
            ),
        ).not.toBeNull();
        expect(container.textContent).not.toContain("Recent transactions");
    });

    it("requests this month, last month and three complete baseline months", async () => {
        await renderOverview();
        expect(
            mocks.flow.mock.calls
                .slice(0, 3)
                .map(([filters]) => [filters.from, filters.to]),
        ).toEqual([
            ["2026-11-01", "2026-11-12"],
            ["2026-10-01", "2026-10-31"],
            ["2026-08-01", "2026-10-31"],
        ]);
    });

    it("shows net worth and its change alongside assets and debts", async () => {
        await renderOverview();
        const hero = section("Your net worth").textContent;

        expect(hero).toContain("-$400,500");
        expect(hero).toContain("+$500 (83.3%)");
        expect(section("Wealth distribution").textContent).toContain("$1,500");
        expect(section("Debts").textContent).toContain("Owed$402,000");
        expect(
            section("Wealth distribution")
                .querySelector('[role="img"]')
                ?.getAttribute("aria-label"),
        ).toBe("What you own: Cash $1,500 (100%)");
    });

    it("compares spending with last month and a typical month", async () => {
        await renderOverview();
        const spending = section("Spending this month").textContent;

        // $1,200 by day 12 against $400 by 12 October.
        expect(container.textContent).toContain("$800 more this month");
        expect(spending).toContain("$1,200spent by day 12");
        expect(spending).toContain("$700 above a typical $200");
        expect(
            container.querySelector('a[href*="categories=Dining+out"]'),
        ).not.toBeNull();
    });

    it("explains savings, cash cover and the next fortnight", async () => {
        await renderOverview();

        expect(container.textContent).toContain("Savings rate80%");
        expect(container.textContent).toContain(
            "$12,000 left after expenses in Aug–Oct",
        );
        expect(container.textContent).toContain("1.5 months");
        const payments = section("Upcoming payments").querySelectorAll(
            "section[aria-label] li",
        );
        expect(payments).toHaveLength(1);
        expect(payments[0]?.textContent).toContain("Rent");
        expect(
            payments[0]?.closest("section")?.getAttribute("aria-label"),
        ).toBe("Sat, 14 Nov");
    });

    it("prioritises attention-worthy insights with links to act on them", async () => {
        await renderOverview();
        const insights = section("Worth a look").textContent;

        expect(insights).toContain("Upcoming payments exceed your cash");
        expect(insights).toContain("Spending is ahead of last month");
        expect(insights).toContain("Dining out is above a typical month");
        expect(insights).toContain("Holiday is behind schedule");
        expect(insights).not.toContain("highest interest rate");
        expect(container.querySelector('a[href="/bills"]')).not.toBeNull();
    });

    it("orders debts by interest rate and projects goals", async () => {
        await renderOverview();
        const debts = section("Debts").textContent ?? "";

        expect(debts.indexOf("Visa")).toBeLessThan(debts.indexOf("Home loan"));
        expect(debts).toContain("20.99%");
        expect(section("Goals").textContent).toContain("Behind");
    });

    it.each(["AUD", "NZD", "USD"])(
        "labels %s totals, reports and exclusions with the reporting currency",
        async (currency) => {
            const base = wealth();
            mocks.wealth.mockReturnValue({
                data: wealth({
                    reportingCurrency: currency,
                    accounts: base.accounts.map((row) => ({
                        ...row,
                        currency,
                    })),
                    liabilities: base.liabilities.map((row) => ({
                        ...row,
                        currency,
                    })),
                    snapshots: base.snapshots.map((row) => ({
                        ...row,
                        currency,
                    })),
                    summary: {
                        ...base.summary,
                        incomplete: true,
                        excludedCurrencies: ["EUR"],
                    },
                }),
                error: null,
                refetch: mocks.refetch,
                isFetching: false,
            });
            mocks.flow.mockImplementation((filters: CashFlowFilters) => ({
                data: { ...flows[filters.from], currency },
                error: null,
                refetch: mocks.refetch,
                isFetching: false,
            }));
            mocks.plan.mockReturnValue({
                data: {
                    ...plan,
                    currency,
                    entries: plan.entries.map((row) => ({ ...row, currency })),
                },
                error: null,
                refetch: mocks.refetch,
                isFetching: false,
            });
            await renderOverview();
            const hero = section("Your net worth").textContent;

            expect(hero).toContain(money(-400_500, currency, true));
            expect(section("Wealth distribution").textContent).toContain(
                money(1500, currency, true),
            );
            expect(section("Debts").textContent).toContain(
                money(402_000, currency, true),
            );
            expect(container.textContent).toContain(
                `Balances in EUR are excluded from ${currency} totals`,
            );
            expect(section("Spending this month").textContent).toContain(
                money(1200, currency, true),
            );
            expect(section("Upcoming payments").textContent).toContain(
                money(2600, currency, true),
            );
            expect(section("Debts").textContent).toContain(
                money(2000, currency, true),
            );
        },
    );

    it("ignores reports in another currency instead of comparing them", async () => {
        mocks.flow.mockImplementation((filters: CashFlowFilters) => ({
            data: { ...flows[filters.from], currency: "NZD" },
            error: null,
            refetch: mocks.refetch,
            isFetching: false,
        }));
        await renderOverview();

        expect(section("Spending this month").textContent).not.toContain(
            "$1,200",
        );
        expect(section("Worth a look").textContent).not.toContain(
            "Spending is ahead",
        );
    });

    it("keeps the rest of the page usable when the plan cannot load", async () => {
        mocks.plan.mockReturnValue({
            data: undefined,
            error: new Error("Plan unavailable"),
            refetch: mocks.refetch,
            isFetching: false,
        });
        await renderOverview();

        expect(section("Upcoming payments").textContent).toContain(
            "Your plan could not be loaded",
        );
        expect(section("Goals").textContent).toContain(
            "Your goals could not be loaded",
        );
        expect(section("Spending this month").textContent).toContain("$1,200");
        expect(section("Worth a look").textContent).not.toContain(
            "Upcoming payments exceed your cash",
        );
        await act(async () =>
            [...document.querySelectorAll("button")]
                .find((node) => node.textContent?.includes("Try again"))
                ?.click(),
        );
        expect(mocks.refetch).toHaveBeenCalled();
    });

    it("waits for every source before listing insights", async () => {
        mocks.flow.mockImplementation(() => ({
            data: undefined,
            error: null,
            refetch: mocks.refetch,
            isFetching: true,
        }));
        await renderOverview();

        expect(
            section("Worth a look").querySelector('[role="status"]')
                ?.textContent,
        ).toContain("Looking for insights");
        expect(section("Your net worth").textContent).toContain("-$400,500");
    });
});
