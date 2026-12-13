"use client";

import {
    type ChartConfig,
    EChartsPieChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import { type ReactElement, useMemo } from "react";
import type { SpendingRow } from "../spending";
import { useFlowAmountFormatter } from "./format";
import { insightTooltip, TooltipAmount } from "./tooltip";

/** Draws the spending ring from the same ordered rows as its accessible legend. */
const SpendingRing = ({
    currency,
    rows,
    total,
}: {
    currency: string;
    rows: SpendingRow[];
    total: number;
}): ReactElement => {
    const compactFormatter = useFlowAmountFormatter(currency);

    // Only the generated keys enter chart CSS, even when category names look alike
    const config = useMemo<ChartConfig>(
        () =>
            Object.fromEntries(
                rows.map(({ id, name, colour }) => [
                    id,
                    {
                        label: name,
                        colors: { light: [colour], dark: [colour] },
                    },
                ]),
            ),
        [rows],
    );

    // The tooltip uses the full category name and amount even when the legend is truncated
    const chartOptions = useMemo(
        () => ({
            tooltip: insightTooltip("item", (index) => {
                const row = rows[index];
                if (!row) return null;

                return (
                    <TooltipAmount
                        label={row.name}
                        colour={row.colour}
                        amount={row.amount}
                        currency={currency}
                    />
                );
            }),
        }),
        [rows, currency],
    );

    return (
        <div className="relative size-44 shrink-0" aria-hidden="true">
            <EChartsPieChart
                className="size-full p-0!"
                data={rows}
                dataKey="amount"
                nameKey="id"
                config={config}
                chartOptions={chartOptions}
            >
                <EChartsPieChart.Tooltip variant="frosted-glass" />

                <EChartsPieChart.Pie
                    isClickable={false}
                    innerRadius={66}
                    paddingAngle={4}
                    cornerRadius={6}
                    outerRadius="100%"
                />
            </EChartsPieChart>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-kumo-subtle">Money out</span>

                <strong className="mt-1 text-xl tabular-nums">
                    {compactFormatter.format(total)}
                </strong>
            </div>
        </div>
    );
};

export default SpendingRing;
