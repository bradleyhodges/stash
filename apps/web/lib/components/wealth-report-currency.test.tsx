import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AssetsContent } from "../../app/components/wealth/assets/assets-content";
import { GoalsController } from "../../app/components/wealth/goals/controller";
import { InvestmentMetrics } from "../../app/components/wealth/investments/investments-metrics";
import { NetWorthHero } from "../../app/components/wealth/overview/net-worth-hero";
import { SuperMetrics } from "../../app/components/wealth/super/super-metrics";
import { money } from "../wealth/format";
import { balanceSheet } from "../wealth/overview";
import type { Asset, Holding, Snapshot, WealthState } from "../wealth/types";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "" } },
}));
vi.mock("@/lib/wealth/client", () => ({
    useWealth: () => ({ data: current }),
}));
vi.mock("@/lib/wealth/budget-plan", () => ({
    useBudgetPlan: () => ({
        data: { currency: current.reportingCurrency, monthlyUnallocated: 1234 },
    }),
}));
vi.mock("../../app/components/wealth/goals/list", () => ({
    GoalsList: () => null,
}));
vi.mock("../../app/components/wealth/assets/assets-provider", () => ({
    useAssets: () => ({
        kind: "other",
        page: 1,
        query: { data: current },
        setPage: vi.fn(),
        missingRecord: false,
    }),
}));
vi.mock("../../app/components/wealth/assets/assets-table", () => ({
    AssetsTable: ({ rows }: { rows: Asset[] }) => (
        <div>
            {rows.map((asset) => (
                <span key={asset.id}>{asset.name}</span>
            ))}
        </div>
    ),
}));
vi.mock("../../app/components/wealth/assets/property-collection", () => ({
    PropertyCollection: () => null,
}));
vi.mock("../../app/components/wealth/assets/vehicle-collection", () => ({
    VehicleCollection: () => null,
}));

// Load the real plots synchronously, replacing only the SVG renderer so selection and formatting stay real.
vi.mock("../../app/components/wealth/overview/charts", async () => {
    const plots = await import("../../app/components/wealth/overview/plots");

    return { NetWorthPlot: plots.NetWorthPlot, PacePlot: plots.PacePlot };
});
vi.mock("recharts", () => {
    const Chart = ({
        data,
        children,
    }: {
        data: { value: number }[];
        children: ReactNode;
    }) => (
        <svg role="img" aria-label="Net worth chart">
            <text data-testid="series">
                {data.map((point) => point.value).join(",")}
            </text>
            {children}
        </svg>
    );

    return {
        ResponsiveContainer: ({ children }: { children: ReactNode }) => (
            <div>{children}</div>
        ),
        AreaChart: Chart,
        LineChart: Chart,
        Area: () => null,
        Line: () => null,
        CartesianGrid: () => null,
        XAxis: () => null,
        Tooltip: () => null,
        YAxis: ({
            tickFormatter,
        }: {
            tickFormatter: (value: number) => string;
        }) => <text data-testid="axis">{tickFormatter(1000)}</text>,
    };
});

const page = { page: 1, limit: 100, total: 3, hasMore: false };
const pagination: WealthState["pagination"] = {
    assets: page,
    accounts: page,
    liabilities: page,
    budgets: page,
    holdings: page,
    trades: page,
    dividends: page,
    superAccounts: page,
    superContributions: page,
    goals: page,
    snapshots: page,
    liabilityPayments: page,
    valuations: page,
};
const currencies = ["AUD", "NZD", "USD"];
const assets: Asset[] = currencies.map((currency, index) => ({
    id: currency,
    kind: "other",
    name: `${currency} asset`,
    currency,
    currentValue: (index + 1) * 100,
    purchaseValue: (index + 1) * 50,
    valuationDate: "2026-10-01",
    isPrimaryResidence: false,
    liabilityIds: [],
}));
const holdings: Holding[] = currencies.map((currency, index) => ({
    id: currency,
    name: `${currency} holding`,
    currency,
    symbol: currency,
    type: "share",
    units: 10,
    currentPrice: (index + 1) * 20,
    priceDate: "2026-10-01",
}));
const snapshots: Snapshot[] = currencies.flatMap((currency, index) =>
    [1, 2].map((day) => ({
        id: `${currency}-${day}`,
        currency,
        date: `2026-10-0${day}`,
        assets: (index + 1) * day * 100,
        super: 0,
        liabilities: 0,
        excludedCurrencies: currencies.filter((code) => code !== currency),
        incomplete: false,
    })),
);
const data = {
    assets,
    holdings,
    accounts: [],
    liabilities: [],
    goals: [],
    summary: {
        assets: 0,
        liabilities: 0,
        super: 5678,
        netWorth: 5678,
        investable: 0,
        excludedCurrencies: [],
        incomplete: false,
        missingBalances: 0,
    },
    pagination,
    reportingCurrency: "AUD",
};
let current = data;
let container: HTMLDivElement, root: Root;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    current = data;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

it.each(currencies)(
    "totals %s assets and investments while keeping every asset in the collection",
    async (currency) => {
        current = { ...data, reportingCurrency: currency };
        await act(async () =>
            root.render(
                <>
                    <AssetsContent sectionHeader={<h2>Assets</h2>} />
                    <InvestmentMetrics data={current} />
                </>,
            ),
        );
        const index = currencies.indexOf(currency) + 1;
        expect(container.textContent).toContain(money(index * 100, currency));
        expect(container.textContent).toContain(money(index * 50, currency));
        expect(container.textContent).toContain(money(index * 200, currency));
        expect(container.textContent).toContain(`Shown assets · ${currency}`);
        expect(container.textContent).toContain(
            `${currency} · using recorded prices`,
        );
        for (const code of currencies)
            expect(container.textContent).toContain(`${code} asset`);
    },
);

it.each(currencies)(
    "shows the %s goal allowance and super summary in their report currency",
    async (currency) => {
        current = { ...data, reportingCurrency: currency };
        await act(async () =>
            root.render(
                <>
                    <GoalsController
                        savingsHeading={<h2>Available for goals</h2>}
                        listHeading={<h2>Goals</h2>}
                    >
                        {null}
                    </GoalsController>
                    <SuperMetrics data={current} />
                </>,
            ),
        );
        expect(container.textContent).toContain(
            `${money(1234, currency)} / month`,
        );
        expect(container.textContent).toContain(money(5678, currency));
        expect(container.textContent).toContain(
            `${currency} · included in net worth`,
        );
    },
);

it("switches snapshot series, current values and chart axes together without connecting different currencies", async ({
    onTestFinished,
}) => {
    // Use a reduced-motion viewport so the real headline settles as each report currency changes.
    vi.stubGlobal("matchMedia", (media: string) => ({
        media,
        matches: media === "(prefers-reduced-motion: reduce)",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            observe() {}
            unobserve() {}
            disconnect() {}
        },
    );
    onTestFinished(() => {
        vi.unstubAllGlobals();
    });

    // The text renderer releases any active Web Animations when it unmounts.
    if (!HTMLElement.prototype.getAnimations) {
        Object.defineProperty(HTMLElement.prototype, "getAnimations", {
            configurable: true,
            value: () => [],
        });
        onTestFinished(() => {
            Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
        });
    }

    for (const currency of currencies) {
        const index = currencies.indexOf(currency) + 1;
        await act(async () =>
            root.render(
                <NetWorthHero
                    netWorth={index * 200}
                    incomplete={false}
                    currency={currency}
                    snapshots={snapshots}
                    partial={false}
                    sheet={balanceSheet(
                        {
                            assets: [],
                            accounts: [],
                            liabilities: [],
                            holdings: [],
                            superAccounts: [],
                        },
                        currency,
                    )}
                />,
            ),
        );
        expect(
            container.querySelector('[data-testid="series"]')?.textContent,
        ).toBe(`${index * 100},${index * 200}`);
        expect(container.textContent).toContain(
            money(index * 200, currency, true),
        );
        expect(container.textContent).toContain(
            `+${money(index * 100, currency, true)}`,
        );
        expect(
            container.querySelector('[data-testid="axis"]')?.textContent,
        ).toBe(
            new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency,
                notation: "compact",
                maximumFractionDigits: 1,
            })
                .format(1000)
                .toLowerCase(),
        );
    }
});
