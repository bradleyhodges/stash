"use client";

import {
    type CashFlow,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import type { JSX } from "react";
import { useMemo } from "react";
// The cash-flow chart wrappers load this plotting module through next/dynamic.
// react-doctor-disable-next-line prefer-dynamic-import
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { spendingColours } from "@/lib/transactions/insight-colours";
import { dateLabel, money } from "@/lib/wealth/format";

const CASH_FLOW_DATE_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
});

export const CashFlowTrend = ({ flow }: { flow: CashFlow }): JSX.Element => {
    const amountFormatter = useFlowAmountFormatter(flow.currency);
    return (
        <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart
                    data={flow.points}
                    accessibilityLayer
                    margin={{ top: 12, right: 2, bottom: 0, left: -8 }}
                    barGap={2}
                >
                    <CartesianGrid
                        vertical={false}
                        stroke="var(--color-kumo-line)"
                        strokeDasharray="3 5"
                    />

                    <XAxis
                        dataKey="date"
                        axisLine={false}
                        tickLine={false}
                        minTickGap={36}
                        tickFormatter={shortDate}
                        tick={{
                            fontSize: 12,
                            fill: "var(--text-color-kumo-subtle)",
                        }}
                        dy={8}
                    />

                    <YAxis
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={amountFormatter.format}
                        width={68}
                        tick={{
                            fontSize: 12,
                            fill: "var(--text-color-kumo-subtle)",
                        }}
                    />

                    <Tooltip
                        isAnimationActive={false}
                        cursor={{
                            fill: "var(--color-primary)",
                            opacity: 0.15,
                        }}
                        content={({ active, payload }) => {
                            const point = payload?.[0]?.payload as
                                | CashFlow["points"][number]
                                | undefined;
                            if (!active || !point) return null;

                            return (
                                <div className="rounded-xl border bg-background p-3 text-sm shadow-lg">
                                    <p className="mb-2 font-medium">
                                        {dateLabel(point.date)}

                                        {point.end !== point.date
                                            ? ` – ${dateLabel(point.end)}`
                                            : ""}
                                    </p>

                                    <p className="text-emerald-700 dark:text-emerald-400">
                                        In {money(point.inflow, flow.currency)}
                                    </p>

                                    <p className="mt-1">
                                        Out{" "}
                                        {money(point.outflow, flow.currency)}
                                    </p>

                                    <p className="mt-2 border-t pt-2 font-medium">
                                        Net {money(point.net, flow.currency)}
                                    </p>
                                </div>
                            );
                        }}
                    />

                    <Bar
                        dataKey="inflow"
                        name="Money in"
                        fill="oklch(62.7% 0.194 149.214)"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={22}
                        isAnimationActive={true}
                    />

                    <Bar
                        dataKey="outflow"
                        name="Money out"
                        fill="oklch(86.9% 0.022 252.894)"
                        radius={[3, 3, 0, 0]}
                        maxBarSize={22}
                        isAnimationActive={true}
                    />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
};

/** Reuse one formatter per displayed currency across chart ticks and compact totals. */
const useFlowAmountFormatter = (currency: string) =>
    useMemo(
        () =>
            new Intl.NumberFormat("en-AU", {
                notation: "compact",
                style: "currency",
                currency,
                maximumFractionDigits: 1,
            }),
        [currency],
    );

const shortDate = (day: string) =>
    CASH_FLOW_DATE_FORMATTER.format(new Date(`${day}T00:00:00Z`));

export const SpendingRing = ({ flow }: { flow: CashFlow }): JSX.Element => {
    const amountFormatter = useFlowAmountFormatter(flow.currency);
    const categories = leadingCategories(flow.categories);

    return (
        <div className="relative mx-auto h-48 w-48 shrink-0" aria-hidden="true">
            <PieChart width={192} height={192} accessibilityLayer={false}>
                <Pie
                    data={categories}
                    dataKey="amount"
                    nameKey="name"
                    innerRadius={66}
                    outerRadius={88}
                    paddingAngle={categories.length > 1 ? 2 : 0}
                    stroke="none"
                    isAnimationActive={false}
                >
                    {categories.map((row, i) => (
                        <Cell
                            key={row.name}
                            fill={spendingColours[i % spendingColours.length]}
                        />
                    ))}
                </Pie>
            </PieChart>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-sm text-kumo-subtle">Money out</span>

                <strong className="mt-1 text-xl tracking-tight tabular-nums">
                    {amountFormatter.format(flow.outflow)}
                </strong>
            </div>
        </div>
    );
};
