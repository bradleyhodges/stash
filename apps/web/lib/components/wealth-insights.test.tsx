import { allocateBudget } from "@repo/database/budget/allocations";
import { composeBudgetPlan } from "@repo/database/budget/compose";
import type {
    CashFlow,
    CashFlowFilters,
} from "@repo/database/transactions/cash-flow";
import { act } from "react";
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
import BudgetPage from "../../app/(routes)/(authenticated)/budget/page";
import { BillsController } from "../../app/components/wealth/bills";
import { GoalsPage } from "../../app/components/wealth/goals";
import { GoalProgressCard } from "../../app/components/wealth/goals/progress-card";
import type { Budget, Goal } from "../wealth/types";

const planState = vi.hoisted(() => ({
    available: true,
    error: null as Error | null,
    refetch: vi.fn(),
}));
const flowState = vi.hoisted(() => ({
    outflow: 0,
    currency: "AUD",
    pending: false,
    error: null as Error | null,
    refetch: vi.fn(),
}));
const goalsState = vi.hoisted(() => ({
    total: 1,
    request: vi.fn(),
}));

vi.mock("@repo/design-system/fonts", () => ({
    font: {
        inter: { className: "font-inter" },
        figtree: { className: "font-figtree" },
    },
}));
vi.mock("@/app/context/instance-config", () => ({
    useInstanceIdentity: () => ({
        currency: "AUD",
        brandfetchClientId: "test",
        instanceName: "Stash",
    }),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: async () => "test-owner",
}));
vi.mock("@/lib/wealth/budget-category-icons", () => ({
    readBudgetCategoryIcons: async () => ({}),
}));
vi.mock("../wealth/bill-matching", () => ({
    useBillMatchingRules: () => ({ data: { rules: [] }, isPending: false }),
}));
vi.mock("@/lib/wealth/payees", () => ({
    usePayeeSearch: (value: string) => value,
    usePayees: () => ({ data: { payees: [], pagination: { hasMore: false } } }),
}));
vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-bar-chart",
    () => ({
        EChartsBarChart: () => null,
    }),
);
vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-pie-chart",
    () => ({
        EChartsPieChart: () => null,
    }),
);
const budgetItems: Budget[] = [
    {
        id: "budget_01M4QMYT73B7FANB0FQAXJ2601",
        name: "Rent",
        direction: "expense",
        currency: "AUD",
        amount: 1200,
        frequency: "month",
        nextDue: "2026-10-01",
    },
    {
        id: "budget_01M4QMYT73B7FANB0FQAXJ2602",
        name: "Insurance",
        direction: "expense",
        currency: "AUD",
        amount: 120,
        frequency: "year",
        nextDue: "2026-11-01",
    },
    {
        id: "budget_01M4QMYT73B7FANB0FQAXJ2603",
        name: "Salary",
        direction: "income",
        currency: "AUD",
        amount: 4000,
        frequency: "month",
        nextDue: "2026-10-01",
    },
];
const goal: Goal = {
    id: "goal_01M4QMYT73B7FANB0FQAXJ2601",
    name: "Emergency fund",
    currency: "AUD",
    targetAmount: 1000,
    savedAmount: 400,
    targetDate: null,
};
vi.mock("@/lib/wealth/client", () => ({
    useWealth: (page = 1, scope?: string) => {
        goalsState.request(page, scope);

        return {
            data: {
                budgets: budgetItems,
                goals:
                    page === 1
                        ? [goal]
                        : [
                              {
                                  ...goal,
                                  id: "goal_01M4QMYT73B7FANB0FQAXJ2602",
                                  name: "Holiday",
                              },
                          ],
                pagination: {
                    budgets: { page: 1, total: 3, limit: 50, hasMore: false },
                    goals: {
                        page,
                        total: goalsState.total,
                        limit: 1,
                        hasMore: page < goalsState.total,
                    },
                },
            },
        };
    },
    useWealthCommand: () => vi.fn(),
}));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlanCommand: () => vi.fn(),
    useBudgetPlan: () => ({
        error: planState.error,
        refetch: planState.refetch,
        data: planState.available
            ? allocateBudget(
                  composeBudgetPlan(
                      {
                          budgets: budgetItems,
                          employments: [],
                          rentals: [],
                          liabilities: [],
                      },
                      "2026-10-09",
                  ),
                  budgetItems.map(({ id, name }) => ({
                      sourceKey: `budget:${id}`,
                      category: name,
                      merchant: "",
                      accountId: null,
                      fundingSourceKey: null,
                  })),
                  [],
                  [],
                  [],
              )
            : undefined,
    }),
}));
vi.mock("@/lib/income/client", () => ({
    useIncome: () => ({ data: { preferences: { startOfWeek: 0 } } }),
}));
vi.mock("@/lib/transactions/client", () => ({
    useCashFlow: ({ from, to }: CashFlowFilters) => ({
        data:
            flowState.pending || flowState.error
                ? undefined
                : ({
                      from,
                      to,
                      currency: flowState.currency,
                      inflow: 0,
                      outflow: flowState.outflow,
                      net: -flowState.outflow,
                      count: flowState.outflow > 0 ? 1 : 0,
                      sources: [],
                      categories:
                          flowState.outflow > 0
                              ? [
                                    {
                                        name: "Rent",
                                        amount: flowState.outflow,
                                        count: 1,
                                    },
                                ]
                              : [],
                      points: [],
                      interval: "day",
                      coverage: {
                          transfers: 0,
                          ignored: 0,
                          unavailable: 0,
                          excludedCurrencies: [],
                          excludedCurrencyCount: 0,
                          latestObservation: to,
                      },
                  } satisfies CashFlow),
        isPending: flowState.pending,
        error: flowState.error,
        refetch: flowState.refetch,
    }),
    useSuggestions: () => ({
        data: { suggestions: [], sampleSize: 25, limited: false },
    }),
    useTransactionCommand: () => vi.fn(),
}));
let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal(
        "ResizeObserver",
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
    window.history.replaceState(null, "", "/");
    planState.available = true;
    planState.error = null;
    planState.refetch.mockClear();
    flowState.outflow = 0;
    flowState.currency = "AUD";
    flowState.pending = false;
    flowState.error = null;
    flowState.refetch.mockClear();
    goalsState.total = 1;
    goalsState.request.mockClear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
});
async function search(name: string, value: string) {
    const input = container.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!input) throw new Error("Search field missing");
    await act(async () => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )?.set?.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
function button(text: string) {
    const found = Array.from(container.querySelectorAll("button")).find(
        (node) => node.textContent === text,
    );
    if (!found) throw new Error(`Missing button ${text}`);

    return found;
}
describe("wealth insight interactions", () => {
    it("filters budget details without changing the monthly plan totals and can recover from no matches", async () => {
        await act(async () => root.render(await BudgetPage()));
        expect(container.querySelectorAll("h1")).toHaveLength(1);
        expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2);
        expect(container.textContent).toContain("Unallocated$2,790.00");

        // The items panel loads its table on first entry
        await act(async () => button("Budget items").click());
        expect(window.location.hash).toBe("#items");
        await act(async () => vi.dynamicImportSettled());
        expect(container.querySelectorAll("[data-budget-item]")).toHaveLength(
            3,
        );
        await search("budgetSearch", "insurance");
        expect(container.querySelectorAll("[data-budget-item]")).toHaveLength(
            1,
        );
        expect(
            container.querySelector("[data-budget-item]")?.textContent,
        ).toContain("Yearly");
        expect(container.textContent).toContain("30%");
        await search("budgetSearch", "no match");
        expect(container.textContent).toContain("No matching budget items");
        await act(async () => button("Clear filters").click());
        expect(container.querySelectorAll("[data-budget-item]")).toHaveLength(
            3,
        );
        expect(container.querySelector('a[href="/income"]')).not.toBeNull();
        await act(async () => button("Overview").click());
        expect(container.textContent).toContain("Unallocated$2,790.00");
    });

    it("compares month-to-date spending with the budget and links to the matching transactions", async () => {
        vi.setSystemTime(new Date("2026-10-14T08:00:00Z"));
        flowState.outflow = 500;

        await act(async () => root.render(await BudgetPage()));

        // The hero includes both expense categories while the link isolates rent
        expect(container.textContent).toContain(
            "Expenses remaining this month",
        );
        expect(container.textContent).toContain("$710.00");
        expect(container.textContent).toContain("41% of budget spent");
        expect(container.textContent).toContain("As at 14 October");

        const rent = container.querySelector<HTMLAnchorElement>(
            'a[aria-label="View Rent transactions"]',
        );
        expect(rent?.textContent).toContain("$1,200.00");
        expect(rent?.textContent).toContain("$500.00");
        expect(rent?.textContent).toContain("$700.00");
        expect(rent?.pathname).toBe("/transactions");
        expect(Object.fromEntries(new URLSearchParams(rent?.search))).toEqual({
            categories: "Rent",
            direction: "expense",
            from: "2026-10-01",
            to: "2026-10-14",
        });
    });

    it("updates the budget status and identifies the overspent category", async () => {
        await act(async () => root.render(await BudgetPage()));
        expect(container.textContent).toContain("On track");
        expect(container.textContent).not.toContain("Not on track");

        flowState.outflow = 2000;
        await act(async () => root.render(await BudgetPage()));
        expect(container.textContent).toContain("Not on track");
        expect(container.textContent).toContain("Rent is $800.00 over budget");
    });

    it("withholds the spending comparison while reports have different currencies", async () => {
        flowState.currency = "NZD";
        flowState.outflow = 2000;
        await act(async () => root.render(await BudgetPage()));
        expect(container.textContent).not.toContain("On track");
        expect(container.textContent).not.toContain("Not on track");
        expect(container.textContent).not.toContain(
            "Expenses remaining this month",
        );
        expect(container.textContent).not.toContain("over budget");
        expect(container.textContent).toContain("Unallocated$2,790.00");
        expect(
            container.querySelector('a[aria-label="View Rent transactions"]')
                ?.textContent,
        ).toContain("Not available");
    });

    it("keeps the income plan visible while spending loads and lets the user retry a failed report", async () => {
        flowState.pending = true;
        await act(async () => root.render(await BudgetPage()));
        expect(
            container.querySelector('[role="status"]')?.textContent,
        ).toContain("Loading this month's spending");
        expect(container.textContent).toContain("Unallocated$2,790.00");

        flowState.pending = false;
        flowState.error = new Error("Spending unavailable");
        await act(async () => root.render(await BudgetPage()));
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("This month's spending couldn't be loaded");
        await act(async () => button("Retry spending").click());
        expect(flowState.refetch).toHaveBeenCalledOnce();
    });

    it("keeps the Budget page shell during loading and errors, then marks stale plan values", async () => {
        planState.available = false;
        await act(async () => root.render(await BudgetPage()));
        expect(container.querySelectorAll("h1")).toHaveLength(1);
        expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2);
        planState.error = new Error("Your plan could not be loaded");
        await act(async () => root.render(await BudgetPage()));
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("couldn't be loaded");
        expect(container.textContent).not.toContain(
            "Your plan could not be loaded",
        );
        await act(async () => button("Try again").click());
        expect(planState.refetch).toHaveBeenCalledOnce();
        planState.available = true;
        await act(async () => root.render(await BudgetPage()));
        expect(container.textContent).toContain(
            "These are the last loaded amounts",
        );
        expect(container.textContent).toContain("Unallocated$2,790.00");
    });
    it("navigates the Bills calendar and retains recurring-payment context", async () => {
        // Start one month before the annual insurance payment in the plan
        vi.setSystemTime(new Date(2026, 9, 9, 12));

        await act(async () =>
            root.render(
                <BillsController
                    suggestionsHeading={<h2>Suggested regular payments</h2>}
                />,
            ),
        );

        /** Read the announced month after each navigation action. */
        const month = (): string | undefined =>
            container.querySelector(
                '[data-slot="calendar-nav"] [aria-live="polite"]',
            )?.textContent;

        expect(month()).toBe("October 2026");

        // Check that navigation updates the scheduled payments as well as the month label
        await act(async () =>
            container
                .querySelector<HTMLButtonElement>('[aria-label="Next month"]')
                ?.click(),
        );

        expect(month()).toBe("November 2026");
        expect(container.querySelector('[role="grid"]')?.textContent).toContain(
            "Insurance",
        );

        await act(async () => button("Today").click());

        expect(month()).toBe("October 2026");
        expect(
            container.querySelector('[role="grid"]')?.textContent,
        ).not.toContain("Insurance");
        expect(container.textContent).toContain("No new patterns to review");
        expect(container.textContent).toContain(
            "Based on 25 cached transactions",
        );
    });
    it("shows no-match feedback for goals and restores the existing progress card", async () => {
        await act(async () => root.render(<GoalsPage />));
        expect(container.querySelectorAll("h1")).toHaveLength(1);
        expect(
            container
                .querySelector('[role="progressbar"]')
                ?.getAttribute("aria-valuenow"),
        ).toBe("40");
        await search("goalSearch", "holiday");
        expect(container.textContent).toContain("No goals match these filters");
        await act(async () => button("Clear filters").click());
        expect(container.querySelector("article")?.textContent).toContain(
            "Emergency fund",
        );
    });
    it("announces capped completion without negative remaining savings or forecast claims", async () => {
        await act(async () =>
            root.render(
                <GoalProgressCard
                    goal={{
                        ...goal,
                        savedAmount: 1250,
                        targetDate: "2026-01-01",
                    }}
                    asOf="2026-10-09"
                />,
            ),
        );
        expect(container.textContent).toContain("Target reached");
        expect(container.textContent).toContain("Your target is covered");
        expect(container.textContent).not.toContain("Past target date");
        expect(
            container
                .querySelector('[role="progressbar"]')
                ?.getAttribute("aria-valuenow"),
        ).toBe("100");
    });
    it("resets goal filters when requesting another page", async () => {
        goalsState.total = 2;
        await act(async () => root.render(<GoalsPage />));
        await search("goalSearch", "Emergency");
        await act(async () => button("Next").click());
        expect(goalsState.request).toHaveBeenLastCalledWith(2, "goals");
        expect(
            container.querySelector<HTMLInputElement>('[name="goalSearch"]')
                ?.value,
        ).toBe("");
        expect(container.querySelector("article")?.textContent).toContain(
            "Holiday",
        );
        expect(container.textContent).toContain("Goals on this page");
        await act(async () => button("Previous").click());
        expect(goalsState.request).toHaveBeenLastCalledWith(1, "goals");
        expect(container.querySelector("article")?.textContent).toContain(
            "Emergency fund",
        );
    });
});
