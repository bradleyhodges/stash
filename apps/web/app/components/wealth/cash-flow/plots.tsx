"use client";

import {
    type CashFlow,
    cashFlowDiagram,
    leadingCategories,
} from "@repo/database/transactions/cash-flow";
import { useMemo } from "react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Pie,
    PieChart,
    ResponsiveContainer,
    Sankey,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";

import { spendingColours } from "@/lib/transactions/insight-colours";
import { dateLabel, money } from "@/lib/wealth/format";

import styles from "./cash-flow.module.css";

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
    cashFlowDateFormatter.format(new Date(`${day}T00:00:00Z`));

export function CashFlowTrend({ flow }: { flow: CashFlow }) {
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
}

export function SpendingRing({ flow }: { flow: CashFlow }) {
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
}

export function MoneySankey({ flow }: { flow: CashFlow }) {
    const data = cashFlowDiagram(flow);
    const height = Math.max(
        400,
        (data.nodes.filter((node) => node.kind === "expense").length + 1) * 64,
    );
    const colour = (index: number) => {
        const node = data.nodes[index];
        if (node?.kind === "source")
            return node.name === "Employment"
                ? "#0d9488"
                : node.name === "Rental income"
                  ? "#0891b2"
                  : "#64748b";
        if (node?.kind === "surplus") return "#0d9488";
        if (node?.kind === "shortfall") return "#d97706";

        return "#114df7";
    };

    return (
        <div
            className="hidden min-w-0 md:block"
            style={{ height }}
            aria-hidden="true"
        >
            <ResponsiveContainer width="100%" height={height} minWidth={0}>
                <Sankey
                    data={data}
                    nodeWidth={8}
                    nodePadding={44}
                    iterations={48}
                    sort={false}
                    margin={{ top: 34, bottom: 22, left: 164, right: 190 }}
                    node={({ x, y, width, height, index }) => {
                        const node = data.nodes[index];
                        if (!node) return null;
                        const left =
                            node.kind === "source" || node.kind === "shortfall";
                        const centre = node.kind === "centre";
                        const labelX = centre
                            ? x + width / 2
                            : left
                              ? x - 12
                              : x + width + 12;
                        const labelY = centre ? y - 20 : y + height / 2 - 3;
                        const label =
                            node.name.length > 23
                                ? `${node.name.slice(0, 21)}…`
                                : node.name;

                        return (
                            <g>
                                <title>
                                    {node.name}:{" "}
                                    {money(node.amount, flow.currency)}
                                </title>
                                <rect
                                    x={x}
                                    y={y}
                                    width={width}
                                    height={height}
                                    rx={3}
                                    fill={colour(index)}
                                />
                                <text
                                    x={labelX}
                                    y={labelY}
                                    textAnchor={
                                        centre
                                            ? "middle"
                                            : left
                                              ? "end"
                                              : "start"
                                    }
                                    fill="currentColor"
                                    fontSize={14}
                                    fontWeight={500}
                                >
                                    {label}
                                </text>
                                {!centre && (
                                    <text
                                        x={labelX}
                                        y={labelY + 20}
                                        textAnchor={left ? "end" : "start"}
                                        fill="var(--text-color-kumo-subtle)"
                                        fontSize={13}
                                    >
                                        {money(node.amount, flow.currency)}
                                    </text>
                                )}
                            </g>
                        );
                    }}
                    link={({
                        sourceX,
                        targetX,
                        sourceY,
                        targetY,
                        sourceControlX,
                        targetControlX,
                        linkWidth,
                        index,
                    }) => {
                        const link = data.links[index];
                        if (!link) return <g />;
                        const end =
                            link.source === 0 ? link.target : link.source;

                        return (
                            <path
                                className={styles.ribbon}
                                d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
                                fill="none"
                                stroke={colour(end)}
                                strokeWidth={linkWidth}
                                strokeOpacity={0.22}
                            >
                                <title>
                                    {data.nodes[link.source]?.name} →{" "}
                                    {data.nodes[link.target]?.name}:{" "}
                                    {money(link.value, flow.currency)}
                                </title>
                            </path>
                        );
                    }}
                />
            </ResponsiveContainer>
        </div>
    );
}

const cashFlowDateFormatter = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
});
