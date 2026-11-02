import { aggregateCashFlow } from "@repo/database/transactions/cash-flow";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, expect, it, vi } from "vitest";

import {
    CashFlowTrend,
    MoneySankey,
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
        Sankey: ({
            data,
            node,
            link,
        }: {
            data: {
                nodes: { name: string }[];
                links: { source: number; target: number }[];
            };
            node: (props: {
                index: number;
                x: number;
                y: number;
                width: number;
                height: number;
            }) => ReactNode;
            link: (props: {
                index: number;
                sourceX: number;
                targetX: number;
                sourceY: number;
                targetY: number;
                sourceControlX: number;
                targetControlX: number;
                linkWidth: number;
            }) => ReactNode;
        }) => (
            <svg data-testid="sankey">
                <title>Cash-flow diagram fixture</title>
                {data.nodes.map((item, index) => (
                    <g key={item.name}>
                        {node({ index, x: 0, y: 0, width: 10, height: 20 })}
                    </g>
                ))}
                {data.links.map((item, index) => (
                    <g key={`${item.source}-${item.target}`}>
                        {link({
                            index,
                            sourceX: 0,
                            sourceY: 0,
                            targetX: 100,
                            targetY: 20,
                            sourceControlX: 25,
                            targetControlX: 75,
                            linkWidth: 10,
                        })}
                    </g>
                ))}
            </svg>
        ),
    };
});
beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));

it.each(["AUD", "NZD", "USD"])(
    "formats %s axes, totals, tooltips and flow diagram labels with the report currency",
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
                        <MoneySankey flow={flow} />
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
            const titles = [...container.querySelectorAll("title")].map(
                (node) => node.textContent,
            );
            expect(titles).toContain(`Food: ${money(50, currency)}`);
            expect(
                titles.some(
                    (title) =>
                        title?.includes("→") &&
                        title.includes(money(50, currency)),
                ),
            ).toBe(true);
        } finally {
            await act(async () => root.unmount());
        }
    },
);
