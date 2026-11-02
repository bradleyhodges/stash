import { aggregateCashFlow } from "@repo/database/transactions/cash-flow";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, it, vi } from "vitest";

import {
    CashFlowTrend,
    SpendingRing,
} from "../../app/components/wealth/cash-flow/plots";
import { money } from "../wealth/format";

const point = {
    date: "2026-10-01",
    end: "2026-10-01",
    inflow: 100,
    outflow: 50,
    net: 50,
};
// Exercise the actual chart labels and tooltip callbacks independently of SVG layout.
vi.mock("recharts", () => {
    const Children = ({ children }: { children: ReactNode }) => (
        <div>{children}</div>
    );

    return {
        ResponsiveContainer: Children,
        BarChart: Children,
        PieChart: Children,
        Pie: Children,
        Bar: () => null,
        CartesianGrid: () => null,
        Cell: () => null,
        XAxis: () => null,
        YAxis: ({
            tickFormatter,
        }: {
            tickFormatter: (value: number) => string;
        }) => <output data-testid="axis">{tickFormatter(1000)}</output>,
        Tooltip: ({
            content,
        }: {
            content: (props: {
                active: boolean;
                payload: { payload: typeof point }[];
            }) => ReactNode;
        }) => (
            <div data-testid="tooltip">
                {content({ active: true, payload: [{ payload: point }] })}
            </div>
        ),
    };
});
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));

it.each(["AUD", "NZD", "USD"])(
    "formats %s axes, totals and tooltips with the report currency",
    async (currency) => {
        const flow = aggregateCashFlow(
            [
                {
                    date: point.date,
                    cents: 10000,
                    source: "other",
                    category: "",
                },
                {
                    date: point.date,
                    cents: -5000,
                    source: "other",
                    category: "Food",
                },
            ],
            { from: point.date, to: point.date, account: "", search: "" },
            {
                transfers: 0,
                ignored: 0,
                unavailable: 0,
                excludedCurrencies: [],
                excludedCurrencyCount: 0,
                latestObservation: null,
            },
            currency,
        );
        const container = document.createElement("div");
        const root = createRoot(container);
        try {
            await act(async () =>
                root.render(
                    <>
                        <CashFlowTrend flow={flow} />
                        <SpendingRing flow={flow} />
                    </>,
                ),
            );
            const formatter = new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency,
                notation: "compact",
                maximumFractionDigits: 1,
            });
            expect(
                container.querySelector('[data-testid="axis"]')?.textContent,
            ).toBe(formatter.format(1000));
            expect(container.querySelector("strong")?.textContent).toBe(
                formatter.format(50),
            );
            expect(
                container.querySelector('[data-testid="tooltip"]')?.textContent,
            ).toContain(`In ${money(100, currency)}`);
            expect(
                container.querySelector('[data-testid="tooltip"]')?.textContent,
            ).toContain(`Net ${money(50, currency)}`);
        } finally {
            await act(async () => root.unmount());
        }
    },
);
