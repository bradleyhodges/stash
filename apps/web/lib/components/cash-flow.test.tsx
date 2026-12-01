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

import { CashFlowHeader } from "../../app/components/wealth/cash-flow/section-header";
import { TransactionInsights } from "../../app/components/wealth/cash-flow/transaction-insights";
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
    ignored: 1,
    unavailable: 0,
    excludedCurrencies: ["USD"],
    excludedCurrencyCount: 1,
    latestObservation: "2026-10-09T00:00:00Z",
};
const flow = aggregateCashFlow(
    [
        { date: "2026-10-02", cents: 10000, category: "", source: "other" },
        {
            date: "2026-10-02",
            cents: -5000,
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
    it.each(["AUD", "NZD", "USD"])(
        "formats %s amounts and coverage consistently in the transactions report",
        async (currency) => {
            const selected = { ...flow, currency };
            mocks.flow.mockReturnValue({ data: selected });
            await act(async () =>
                root.render(
                    <TransactionInsights
                        filters={filters}
                        sectionHeader={<h2>Transactions</h2>}
                    />,
                ),
            );
            expect(container.textContent).toContain(money(100, currency));
            expect(container.textContent).toContain(money(50, currency));
            expect(container.textContent).toContain(
                `other credits (${money(100, currency)})`,
            );
            expect(container.textContent).toContain(
                `· ${currency} · Perth dates`,
            );
            const categories = [...container.querySelectorAll("li")].filter(
                (node) => node.textContent?.includes("Groceries"),
            );
            expect(
                categories.some((node) =>
                    node.textContent?.includes(money(50, currency)),
                ),
            ).toBe(true);
        },
    );
    it.each(["AUD", "NZD", "USD"])(
        "explains empty %s reports without falling back to AUD",
        async (currency) => {
            mocks.flow.mockReturnValue({
                data: aggregateCashFlow([], filters, coverage, currency),
            });
            await act(async () =>
                root.render(
                    <TransactionInsights
                        filters={filters}
                        sectionHeader={<h2>Transactions</h2>}
                    />,
                ),
            );
            expect(container.textContent).toContain(
                `Only posted ${currency} activity`,
            );
            expect(container.querySelector("[data-chart]")).toBeNull();
        },
    );
    it("keeps cached figures visible while reporting a failed refresh", async () => {
        mocks.flow.mockReturnValue({
            data: flow,
            error: new Error("Refresh failed"),
            refetch: mocks.refetch,
        });
        await act(async () =>
            root.render(
                <TransactionInsights
                    filters={filters}
                    sectionHeader={
                        <CashFlowHeader title="Cash flow at a glance" />
                    }
                />,
            ),
        );
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("Showing your last loaded information");
        expect(container.textContent).not.toContain("Refresh failed");
        expect(container.textContent).toContain("$100.00");
        expect(container.textContent).toContain("2 included transactions");
        const retry = [...container.querySelectorAll("button")].find(
            (button) => button.textContent === "Retry update",
        );
        await act(async () => retry?.click());
        expect(mocks.refetch).toHaveBeenCalledOnce();
    });
    it("makes the unmatched-credit basis and exclusions visible", async () => {
        await act(async () =>
            root.render(
                <TransactionInsights
                    filters={filters}
                    sectionHeader={
                        <CashFlowHeader title="Cash flow at a glance" />
                    }
                />,
            ),
        );
        expect(container.textContent).toContain(
            "not attributed to employment or rent",
        );
        expect(container.textContent).toContain(
            "2 transfers · 1 ignored receipts · 1 transactions in USD",
        );
        expect(container.querySelector('a[href="/income"]')).not.toBeNull();
    });
    it("uses empty-state guidance instead of a zero-value chart", async () => {
        mocks.flow.mockReturnValue({
            data: aggregateCashFlow([], filters, coverage),
        });
        await act(async () =>
            root.render(
                <TransactionInsights
                    filters={filters}
                    sectionHeader={
                        <CashFlowHeader title="Cash flow at a glance" />
                    }
                />,
            ),
        );
        expect(container.textContent).toContain("No matching cash flow");
        expect(container.querySelector("[data-chart]")).toBeNull();
    });
    it("keeps unbounded table queries available while explaining chart bounds", async () => {
        await act(async () =>
            root.render(
                <TransactionInsights
                    filters={{ ...filters, from: "" }}
                    sectionHeader={
                        <CashFlowHeader title="Cash flow at a glance" />
                    }
                />,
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
            root.render(
                <TransactionInsights
                    filters={filters}
                    sectionHeader={
                        <CashFlowHeader title="Cash flow at a glance" />
                    }
                />,
            ),
        );
        expect(container.textContent).toContain("couldn’t be loaded");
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
