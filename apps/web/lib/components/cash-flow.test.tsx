import {
    aggregateCashFlow,
    type CashFlow,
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
import { TransactionInsights } from "../../app/components/wealth/transactions/insights";
import { money } from "../wealth/format";

vi.mock("@repo/design-system/fonts", () => ({
    font: { inter: { className: "font-inter" } },
}));
vi.mock("next/dynamic", () => ({
    default: () => () => <div data-chart="true" />,
}));
const mocks = vi.hoisted(() => ({ flow: vi.fn(), refetch: vi.fn() }));
vi.mock("@/lib/transactions/client", () => ({ useCashFlow: mocks.flow }));
const filters = {
    from: "2026-10-01",
    to: "2026-10-09",
    account: "",
    search: "",
};
const coverage: CashFlow["coverage"] = {
    transfers: 2,
    ignored: 3,
    unavailable: 0,
    excludedCurrencies: ["EUR"],
    excludedCurrencyCount: 4,
    latestObservation: "2026-10-09T00:00:00Z",
};
const flow = aggregateCashFlow(
    [
        { date: "2026-10-02", cents: 10000, category: "", source: "other" },
        {
            date: "2026-10-02",
            cents: -4000,
            category: "Groceries",
            source: "other",
        },
    ],
    filters,
    coverage,
);
let root: Root, container: HTMLDivElement;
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
});
beforeEach(() => {
    vi.clearAllMocks();
    mocks.flow.mockReturnValue({ data: flow, refetch: mocks.refetch });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
describe("cash-flow chart states", () => {
    it("measures the first report without starting the chart renderer", async () => {
        mocks.flow.mockReturnValue({ isFetching: true });
        await act(async () =>
            root.render(<TransactionInsights filters={filters} />),
        );

        expect(container.querySelector("[skullet-status]")?.textContent).toBe(
            "Loading cash flow…",
        );
        expect(
            container.querySelector('[inert][aria-hidden="true"] dl'),
        ).not.toBeNull();
        expect(container.querySelector("[data-chart]")).toBeNull();

        mocks.flow.mockReturnValue({ data: flow, isFetching: true });
        await act(async () =>
            root.render(<TransactionInsights filters={filters} />),
        );

        expect(container.querySelector("[skullet-status]")).toBeNull();
        expect(container.querySelector("[data-chart]")).not.toBeNull();
    });

    it.each(["AUD", "NZD", "USD"])(
        "formats %s amounts and coverage consistently in the transactions report",
        async (currency) => {
            const selected = { ...flow, currency };
            mocks.flow.mockReturnValue({ data: selected });
            await act(async () =>
                root.render(<TransactionInsights filters={filters} />),
            );

            // Check the report totals independently of the legend and unmatched credits
            expect(
                Array.from(
                    container.querySelectorAll("dl dd"),
                    (amount) => amount.textContent,
                ),
            ).toEqual([
                money(100, currency),
                money(40, currency),
                money(60, currency),
            ]);

            expect(container.textContent).toContain(
                `other credits (${money(100, currency)})`,
            );
            expect(container.textContent).toContain(
                "Based on 2 transactions from 1 Oct 2026 – 9 Oct 2026",
            );

            const groceries = [...container.querySelectorAll("li")].find(
                (node) => node.textContent?.includes("Groceries"),
            );
            expect(groceries?.textContent).toContain(money(40, currency));
        },
    );
    it.each(["AUD", "NZD", "USD"])(
        "explains empty %s reports without falling back to AUD",
        async (currency) => {
            mocks.flow.mockReturnValue({
                data: aggregateCashFlow([], filters, coverage, currency),
            });
            await act(async () =>
                root.render(<TransactionInsights filters={filters} />),
            );
            expect(container.textContent).toContain(
                `Only posted ${currency} activity`,
            );
            expect(container.textContent).toContain("4 transactions in EUR");
            expect(container.textContent).toContain("2 transfers");
            expect(container.querySelector("[data-chart]")).toBeNull();
        },
    );
    it.each([0, 50])(
        "keeps the shortfall but hides the allocation bar with %i incoming",
        async (inflow) => {
            mocks.flow.mockReturnValue({
                data: { ...flow, inflow, outflow: 100, net: inflow - 100 },
            });
            await act(async () =>
                root.render(<TransactionInsights filters={filters} />),
            );

            expect(container.textContent).toContain("Cash-flow shortfall");
            expect(container.querySelectorAll("dl dd")[2]?.textContent).toBe(
                money(100 - inflow, flow.currency),
            );
            expect(container.querySelector('i[style*="width"]')).toBeNull();
        },
    );

    it("keeps the grouped legend and exposes the full breakdown and trend on demand", async () => {
        const categories = Array.from({ length: 7 }, (_, index) => ({
            name: `Category ${index + 1}`,
            amount: 10 - index,
            count: 1,
        }));
        mocks.flow.mockReturnValue({
            data: { ...flow, categories, outflow: 49, net: 51 },
        });
        await act(async () =>
            root.render(<TransactionInsights filters={filters} />),
        );

        // Check the summary independently of the hidden disclosure content
        expect(container.querySelector("ol")?.textContent).toContain(
            "Remaining categories",
        );
        expect(container.querySelector("ol")?.textContent).not.toContain(
            "Category 7",
        );
        expect(container.querySelectorAll("i[style*='width']")).toHaveLength(2);
        const triggers = [
            ...container.querySelectorAll<HTMLButtonElement>("button"),
        ];
        const all = triggers.find(
            (button) => button.textContent === "View all 7 categories",
        );
        const trend = triggers.find(
            (button) => button.textContent === "Cash flow over time",
        );
        await act(async () => all?.click());
        expect(all?.getAttribute("aria-expanded")).toBe("true");
        expect(
            container.querySelector('[data-slot="collapsible-content"] dl')
                ?.textContent,
        ).toContain("Category 7$4.00");

        expect(container.querySelectorAll("[data-chart]")).toHaveLength(1);
        await act(async () => trend?.click());
        expect(container.textContent).toContain("Daily totals");
        expect(container.querySelectorAll("[data-chart]")).toHaveLength(2);
    });

    it("keeps cached figures visible while reporting a failed refresh", async () => {
        mocks.flow.mockReturnValue({
            data: flow,
            error: new Error("Refresh failed"),
            refetch: mocks.refetch,
        });
        await act(async () =>
            root.render(<TransactionInsights filters={filters} />),
        );
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("Showing your last loaded information");
        expect(container.textContent).not.toContain("Refresh failed");
        expect(container.textContent).toContain("$100.00");
        expect(container.textContent).toContain("Based on 2 transactions");

        const retry = [...container.querySelectorAll("button")].find(
            (button) => button.textContent === "Retry update",
        );
        await act(async () => retry?.click());
        expect(mocks.refetch).toHaveBeenCalledOnce();
    });
    it("makes the unmatched-credit basis and exclusions visible", async () => {
        await act(async () =>
            root.render(<TransactionInsights filters={filters} />),
        );
        expect(container.textContent).toContain(
            "not attributed to employment or rent",
        );

        // Verify each exclusion in the explanation independently of the list punctuation
        const exclusions = [...container.querySelectorAll("p")].find(
            (paragraph) => paragraph.textContent.includes("Does not include"),
        );
        expect(exclusions?.textContent).toContain("2 transfers");
        expect(exclusions?.textContent).toContain("3 ignored receipts");
        expect(exclusions?.textContent).toContain("4 transactions in EUR");
        expect(exclusions?.textContent).not.toContain("unavailable amounts");

        expect(container.querySelector('a[href="/income"]')).not.toBeNull();
    });
    it("keeps unbounded table queries available while explaining chart bounds", async () => {
        await act(async () =>
            root.render(
                <TransactionInsights filters={{ ...filters, from: "" }} />,
            ),
        );
        expect(container.textContent).toContain(
            "Charts are available for selections of up to 366 days",
        );
        expect(container.querySelector("[data-chart]")).toBeNull();
    });
    it("shows retryable errors without rendering old figures", async () => {
        mocks.flow.mockReturnValue({
            error: new Error("Narrow the period"),
            refetch: mocks.refetch,
        });
        await act(async () =>
            root.render(<TransactionInsights filters={filters} />),
        );
        expect(container.textContent).toContain("couldn't be loaded");
        expect(container.textContent).not.toContain("Narrow the period");
        expect(container.textContent).not.toContain("$100.00");
        const retry = [...container.querySelectorAll("button")].find((b) =>
            /try again|retry/i.test(b.textContent ?? ""),
        );
        expect(retry).toBeDefined();
        await act(async () => retry?.click());
        expect(mocks.refetch).toHaveBeenCalledOnce();
    });
});
