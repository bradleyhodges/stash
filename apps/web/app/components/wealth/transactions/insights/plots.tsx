"use client";

import type { CashFlow } from "@repo/database/transactions/cash-flow";
import {
    type ChartConfig,
    EChartsBarChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import { type ReactElement, useMemo, useState } from "react";
import { FLOW_SERIES } from "@/lib/transactions/insight-colours";
import { money } from "@/lib/wealth/format";
import { periodLabel, useFlowAmountFormatter } from "./chart/format";
import { insightTooltip, TooltipAmount } from "./chart/tooltip";

const SHORT_DATE = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
});
const FLOW_CONFIG: ChartConfig = Object.fromEntries(
    FLOW_SERIES.map(({ key, label, colour }) => [
        key,
        { label, colors: { light: [colour], dark: [colour] } },
    ]),
);

/** Compares incoming and outgoing amounts across every period in the selected range. */
export const CashFlowTrend = ({ flow }: { flow: CashFlow }): ReactElement => {
    const { currency, points } = flow;
    const amountFormatter = useFlowAmountFormatter(currency);

    // Keep empty periods on the time axis and preserve the report order for tooltip lookups
    const data = useMemo(
        () =>
            points.map(({ date, inflow, outflow }) => ({
                date,
                inflow,
                outflow,
            })),
        [points],
    );

    // Trigger across the whole period so even zero-height bars have an exact breakdown
    const chartOptions = useMemo(
        () => ({
            tooltip: {
                ...insightTooltip("axis", (index) => {
                    const point = points[index];
                    if (!point) return null;

                    return (
                        <>
                            <span className="font-medium">
                                {periodLabel(point)}
                            </span>

                            {FLOW_SERIES.map(({ key, label, colour }) => (
                                <TooltipAmount
                                    key={key}
                                    label={label}
                                    colour={colour}
                                    amount={point[key]}
                                    currency={currency}
                                />
                            ))}

                            <div className="border-t border-background/25 pt-2">
                                <TooltipAmount
                                    label="Net"
                                    amount={point.net}
                                    currency={currency}
                                />
                            </div>
                        </>
                    );
                }),
                axisPointer: { type: "shadow" },
            },
        }),
        [points, currency],
    );

    // A native range provides arrow-key navigation and announces the exact values behind the canvas
    const [keyboardIndex, setKeyboardIndex] = useState<number>();
    const current = points[keyboardIndex ?? 0];

    return (
        <>
            {current && (
                <input
                    type="range"
                    className="peer sr-only"
                    aria-label="In and out over time"
                    aria-valuetext={`${periodLabel(current)}, in ${money(current.inflow, currency)}, out ${money(current.outflow, currency)}, net ${money(current.net, currency)}`}
                    min={0}
                    max={points.length - 1}
                    value={keyboardIndex ?? 0}
                    onFocus={() => setKeyboardIndex(0)}
                    onChange={(event) =>
                        setKeyboardIndex(event.currentTarget.valueAsNumber)
                    }
                    onBlur={() => setKeyboardIndex(undefined)}
                />
            )}

            <EChartsBarChart
                className="h-64 w-full min-w-0 rounded-md peer-focus-visible:ring-2 peer-focus-visible:ring-primary"
                data={data}
                config={FLOW_CONFIG}
                barRadius={6}
                chartOptions={chartOptions}
            >
                <EChartsBarChart.Grid />

                <EChartsBarChart.XAxis
                    dataKey="date"
                    hideDots
                    tickFormatter={(date) => SHORT_DATE.format(new Date(date))}
                />

                <EChartsBarChart.YAxis
                    hideDots
                    tickFormatter={(value) =>
                        amountFormatter.format(Number(value))
                    }
                />

                <EChartsBarChart.Tooltip
                    variant="frosted-glass"
                    defaultIndex={keyboardIndex}
                />

                {FLOW_SERIES.map(({ key }) => (
                    <EChartsBarChart.Bar
                        key={key}
                        dataKey={key}
                        maxWidth={22}
                    />
                ))}
            </EChartsBarChart>
        </>
    );
};
