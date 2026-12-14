import {
    aggregateCashFlow,
    type CashFlow,
    type FlowPoint,
} from "@repo/database/transactions/cash-flow";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FlowSpending } from "../../app/components/wealth/transactions/insights/spent-on";
import { CashFlowTrend } from "../../app/components/wealth/transactions/insights/spent-on/charts/cash-flow";
import { dateLabel, money } from "../wealth/format";

type TooltipOptions = {
    tooltip: {
        formatter: (
            params: { dataIndex: number } | { dataIndex: number }[],
        ) => string;
    };
};

// Exercise both real chart formatters without requiring a canvas layout in jsdom
vi.mock(
    "../../app/components/wealth/transactions/insights/spent-on/charts",
    async () => ({
        SpendingRing: (
            await import(
                "../../app/components/wealth/transactions/insights/spent-on/charts/spending"
            )
        ).default,
    }),
);

vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-bar-chart",
    () => ({
        EChartsBarChart: Object.assign(
            ({
                children,
                chartOptions,
                data,
            }: {
                children: ReactNode;
                chartOptions: TooltipOptions;
                data: Pick<FlowPoint, "date" | "inflow" | "outflow">[];
            }) => (
                <>
                    {children}

                    {data.map(({ date }, dataIndex) => (
                        <output key={date} data-testid="trend" data-date={date}>
                            {chartOptions.tooltip.formatter([
                                { dataIndex },
                                { dataIndex },
                            ])}
                        </output>
                    ))}
                </>
            ),
            {
                Bar: ({ dataKey }: { dataKey: string }) => (
                    <span data-series={dataKey} />
                ),
                Grid: () => null,
                Tooltip: () => null,
                XAxis: () => null,
                YAxis: ({
                    tickFormatter,
                }: {
                    tickFormatter: (value: string) => string;
                }) => (
                    <output data-testid="axis">{tickFormatter("1000")}</output>
                ),
            },
        ),
    }),
);

vi.mock(
    "@repo/design-system/components/evilcharts/charts/echarts-pie-chart",
    () => ({
        EChartsPieChart: Object.assign(
            ({
                data,
                config,
                chartOptions,
            }: {
                data: { id: string }[];
                config: Record<string, { label: string }>;
                chartOptions: TooltipOptions;
            }) => (
                <>
                    {data.map(({ id }, dataIndex) => (
                        <output key={id} data-label={config[id].label}>
                            {chartOptions.tooltip.formatter({ dataIndex })}
                        </output>
                    ))}
                </>
            ),
            { Pie: () => null, Tooltip: () => null },
        ),
    }),
);

/** Read tooltip text as the browser would, including escaped bank category names. */
const tooltipText = (element: Element | null): string =>
    new DOMParser().parseFromString(element?.textContent ?? "", "text/html")
        .body.textContent;

const coverage: CashFlow["coverage"] = {
    transfers: 0,
    ignored: 0,
    unavailable: 0,
    excludedCurrencies: [],
    excludedCurrencyCount: 0,
    latestObservation: null,
};

it("keeps the dates, tooltips and keyboard control in the same chronological order", async () => {
    const from = "2026-10-01";
    const empty = "2026-10-02";
    const to = "2026-10-03";
    const currency = "AUD";
    const flow = aggregateCashFlow(
        [
            { date: from, cents: 10000, source: "other", category: "" },
            { date: to, cents: -2500, source: "other", category: "Groceries" },
        ],
        { from, to, account: "", search: "" },
        coverage,
        currency,
    );
    const points = [...flow.points].reverse();
    const container = document.createElement("div");
    const root = createRoot(container);

    try {
        await act(async () =>
            root.render(<CashFlowTrend flow={{ ...flow, points }} />),
        );

        // Check the stack order and the matching tooltip at every plotted date
        const bars = [...container.querySelectorAll("[data-series]")];
        expect(bars.map((bar) => bar.getAttribute("data-series"))).toEqual([
            "inflow",
            "outflow",
        ]);
        const periods = [
            ...container.querySelectorAll('[data-testid="trend"]'),
        ];
        expect(
            periods.map((period) => period.getAttribute("data-date")),
        ).toEqual([from, empty, to]);
        expect(periods.map(tooltipText)).toEqual([
            `${dateLabel(from)}In${money(100, currency)}Out${money(0, currency)}Net${money(100, currency)}`,
            `${dateLabel(empty)}In${money(0, currency)}Out${money(0, currency)}Net${money(0, currency)}`,
            `${dateLabel(to)}In${money(0, currency)}Out${money(25, currency)}Net${money(-25, currency)}`,
        ]);
        expect(points.map(({ date }) => date)).toEqual([to, empty, from]);

        // Move the range control to the last plotted period and check what it announces
        const slider = container.querySelector('input[type="range"]');
        if (!(slider instanceof HTMLInputElement))
            throw new Error("Missing cash-flow range control");
        expect(slider.getAttribute("aria-valuetext")).toContain(
            dateLabel(from),
        );
        await act(async () => {
            Object.getOwnPropertyDescriptor(
                HTMLInputElement.prototype,
                "value",
            )?.set?.call(slider, "2");
            slider.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(slider.getAttribute("aria-valuetext")).toBe(
            `${dateLabel(to)}, in ${money(0, currency)}, out ${money(25, currency)}, net ${money(-25, currency)}`,
        );
    } finally {
        await act(async () => root.unmount());
    }
});

it.each(["AUD", "NZD", "USD"])(
    "uses %s for partial periods, spending totals and distinct category tooltips",
    async (currency) => {
        // The first week ends on Sunday and both labels would collide if punctuation were stripped
        const date = "2026-10-01";
        const flow = aggregateCashFlow(
            [
                { date, cents: 10000, source: "other", category: "" },
                {
                    date,
                    cents: -8000,
                    source: "other",
                    category: "Food & drink",
                },
                {
                    date,
                    cents: -7000,
                    source: "other",
                    category: "Food / drink",
                },
            ],
            { from: date, to: "2026-11-30", account: "", search: "" },
            coverage,
            currency,
        );
        const container = document.createElement("div");
        const root = createRoot(container);

        try {
            await act(async () =>
                root.render(
                    <>
                        <CashFlowTrend flow={flow} />

                        <FlowSpending flow={flow} />
                    </>,
                ),
            );

            // Compact display belongs only on the axis and in the centre of the ring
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
                formatter.format(150),
            );

            // A shared axis tooltip includes the exact date bounds and the signed net amount
            const trend = tooltipText(
                container.querySelector('[data-testid="trend"]'),
            );
            expect(trend).toContain(
                `${dateLabel(date)} – ${dateLabel("2026-10-04")}`,
            );
            expect(trend).toContain(`In${money(100, currency)}`);
            expect(trend).toContain(`Out${money(150, currency)}`);
            expect(trend).toContain(`Net${money(-50, currency)}`);

            // Check the legend and tooltip against each original name, in descending amount order
            const slices = [
                ...container.querySelectorAll("output[data-label]"),
            ];
            expect(
                slices.map((slice) => slice.getAttribute("data-label")),
            ).toEqual(["Food & drink", "Food / drink"]);
            expect(slices.map(tooltipText)).toEqual([
                `Food & drink${money(80, currency)}`,
                `Food / drink${money(70, currency)}`,
            ]);
        } finally {
            await act(async () => root.unmount());
        }
    },
);
