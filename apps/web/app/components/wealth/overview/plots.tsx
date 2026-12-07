"use client";

import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { memo, useId } from "react";
// The overview chart wrappers load this plotting module through next/dynamic.
// react-doctor-disable-next-line prefer-dynamic-import
import {
    Area,
    AreaChart,
    CartesianGrid,
    Line,
    LineChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { dateLabel, money } from "@/lib/wealth/format";
import type {
    NetWorthPoint,
    NetWorthRange,
    PacePoint,
} from "@/lib/wealth/overview";
import { SERIES_VARIABLES } from "./palette";

const DAY_MONTH_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
});

const MONTH_YEAR_FORMATTER = new Intl.DateTimeFormat("en-AU", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
});

const AXIS_TICK = { fontSize: 12, fill: "var(--text-color-kumo-subtle)" };

/**
 * Formats an axis value as compact currency, such as "$1.2M".
 *
 * @param currency - The ISO currency code.
 * @returns A formatter suitable for a Recharts `tickFormatter`.
 */
const compactCurrency = (currency: string): ((value: number) => string) => {
    const formatter = new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency,
        notation: "compact",
        maximumFractionDigits: 1,
    });

    return (value: number) => formatter.format(value)?.toLowerCase();
};

/**
 * Renders the end-of-series marker with a surface-coloured ring.
 *
 * The ring keeps the marker legible where it sits on top of the line.
 *
 * @param props - The coordinates supplied by Recharts.
 * @returns The marker for the final point, or an empty group otherwise.
 */
const EndMarker = ({
    cx,
    cy,
    index,
    last,
}: {
    cx?: number;
    cy?: number;
    index?: number;
    last: number;
}) =>
    index === last && cx !== undefined && cy !== undefined ? (
        <circle
            cx={cx}
            cy={cy}
            r={4.5}
            fill="var(--series-accent)"
            stroke="var(--color-background)"
            strokeWidth={2}
        />
    ) : (
        <g />
    );

/**
 * Draws recorded net worth over time as a single line with a light wash.
 *
 * The x-axis is a true time scale, so uneven gaps between snapshots stay
 * visible instead of being spaced evenly. Memoization keeps unrelated parent
 * updates from replacing Recharts' axis settings during the entrance animation.
 *
 * @param props.points - Saved snapshots in date order, including quality flags.
 * @param props.currency - The reporting currency.
 * @param props.range - The selected period, which sets the tick format.
 */
const NetWorthPlotContent = ({
    points,
    currency,
    range,
}: {
    points: NetWorthPoint[];
    currency: string;
    range: NetWorthRange;
}) => {
    const gradient = useId();
    const short = range === "1m" || range === "3m";

    return (
        <div
            className={cn(
                "h-56 w-full min-w-0 outline-0! sm:h-64",
                SERIES_VARIABLES,
            )}
        >
            <ResponsiveContainer
                width="100%"
                height="100%"
                minWidth={0}
                className="outline-0!"
            >
                <AreaChart
                    data={points}
                    accessibilityLayer
                    margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
                >
                    <defs>
                        <linearGradient
                            id={gradient}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0%"
                                stopColor="var(--series-accent)"
                                stopOpacity={0.16}
                            />

                            <stop
                                offset="100%"
                                stopColor="var(--series-accent)"
                                stopOpacity={0.01}
                            />
                        </linearGradient>
                    </defs>

                    <CartesianGrid vertical={false} stroke="#f4f4f5" />

                    <XAxis
                        dataKey="timestamp"
                        type="number"
                        scale="time"
                        domain={["dataMin", "dataMax"]}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={48}
                        tick={AXIS_TICK}
                        dy={8}
                        tickFormatter={(value: number) =>
                            (short
                                ? DAY_MONTH_FORMATTER
                                : MONTH_YEAR_FORMATTER
                            ).format(value)
                        }
                    />

                    <YAxis
                        axisLine={false}
                        tickLine={false}
                        width={64}
                        domain={["auto", "auto"]}
                        tick={{ ...AXIS_TICK }}
                        dx={10}
                        orientation="right"
                        tickFormatter={compactCurrency(currency)}
                    />

                    <Tooltip
                        isAnimationActive={false}
                        cursor={{
                            stroke: "var(--text-color-kumo-subtle)",
                            strokeWidth: 1,
                        }}
                        content={({ active, payload }) => {
                            const point = payload?.[0]?.payload as
                                | NetWorthPoint
                                | undefined;

                            if (!active || !point) return null;

                            return (
                                <div className="rounded-lg border border-kumo-line bg-background px-3 py-2 text-sm shadow-md">
                                    <p className="font-semibold">
                                        {money(point.value, currency, true)}
                                    </p>

                                    <p className="mt-0.5 text-kumo-subtle">
                                        {dateLabel(point.date)}
                                    </p>

                                    {point.incomplete && (
                                        <p className="mt-1 text-kumo-subtle">
                                            Includes missing or older values
                                        </p>
                                    )}
                                </div>
                            );
                        }}
                    />

                    <Area
                        type="monotone"
                        //type="linear"
                        dataKey="value"
                        name="Net worth"
                        stroke="var(--series-accent)"
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        fill={`url(#${gradient})`}
                        isAnimationActive="auto"
                        animationDuration={1300}
                        animationEasing="ease-in-out"
                        animationBegin={200}
                        dot={({ cx, cy, index }) => (
                            <EndMarker
                                key={`net-worth-${index}`}
                                cx={cx}
                                cy={cy}
                                index={index}
                                last={points.length - 1}
                            />
                        )}
                        activeDot={{
                            r: 6,
                            fill: "var(--color-background)",
                            stroke: "var(--series-accent)",
                            strokeWidth: 2.5,
                        }}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
};

/** Keep unchanged chart settings stable while the surrounding overview updates. */
export const NetWorthPlot = memo(NetWorthPlotContent);

/**
 * Compares cumulative spending this month with last month, day by day.
 *
 * This month is the emphasised series; last month is a recessive reference,
 * so the reader sees at a glance whether spending is running ahead or behind.
 *
 * @param props.points - Cumulative totals by day of the month.
 * @param props.day - Today's day of the month, where this month's line ends.
 * @param props.currency - The reporting currency.
 * @param props.previousLabel - The name of last month, used in the tooltip.
 */
export const PacePlot = ({
    points,
    day,
    currency,
    previousLabel,
}: {
    points: PacePoint[];
    day: number;
    currency: string;
    previousLabel: string;
}): JSX.Element => (
    <div className={`h-52 w-full min-w-0 ${SERIES_VARIABLES}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <LineChart
                data={points}
                accessibilityLayer
                margin={{ top: 10, right: 10, bottom: 0, left: 0 }}
            >
                <CartesianGrid
                    vertical={false}
                    stroke="var(--color-kumo-line)"
                />

                <XAxis
                    dataKey="day"
                    type="number"
                    domain={[1, points.length]}
                    ticks={[1, 8, 15, 22, 29].filter(
                        (tick) => tick <= points.length,
                    )}
                    axisLine={false}
                    tickLine={false}
                    tick={AXIS_TICK}
                    dy={8}
                />

                <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    domain={[0, "auto"]}
                    tick={AXIS_TICK}
                    tickFormatter={compactCurrency(currency)}
                />

                <Tooltip
                    isAnimationActive={false}
                    cursor={{
                        stroke: "var(--text-color-kumo-subtle)",
                        strokeWidth: 1,
                    }}
                    content={({ active, payload }) => {
                        const point = payload?.[0]?.payload as
                            | PacePoint
                            | undefined;

                        if (!active || !point) return null;

                        return (
                            <div className="min-w-40 rounded-lg border border-kumo-line bg-background px-3 py-2 text-sm shadow-md">
                                <p className="text-kumo-subtle">
                                    By day {point.day}
                                </p>

                                {[
                                    {
                                        label: "This month",
                                        value: point.current,
                                        key: "bg-(--series-accent)",
                                    },
                                    {
                                        label: previousLabel,
                                        value: point.previous,
                                        key: "bg-(--series-muted)",
                                    },
                                ].map(
                                    (row) =>
                                        row.value !== null && (
                                            <p
                                                key={row.label}
                                                className="mt-1 flex items-center gap-2"
                                            >
                                                <span
                                                    aria-hidden="true"
                                                    className={`h-0.5 w-3 rounded-full ${row.key}`}
                                                />

                                                <span className="font-semibold">
                                                    {money(
                                                        row.value,
                                                        currency,
                                                        true,
                                                    )}
                                                </span>

                                                <span className="text-kumo-subtle">
                                                    {row.label}
                                                </span>
                                            </p>
                                        ),
                                )}
                            </div>
                        );
                    }}
                />

                <Line
                    type="linear"
                    dataKey="previous"
                    name={previousLabel}
                    stroke="var(--series-muted)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    dot={false}
                    activeDot={{
                        r: 4,
                        fill: "var(--series-muted)",
                        stroke: "var(--color-background)",
                        strokeWidth: 2,
                    }}
                    isAnimationActive={false}
                />

                <Line
                    type="linear"
                    dataKey="current"
                    name="This month"
                    stroke="var(--series-accent)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    connectNulls={false}
                    dot={({ cx, cy, index }) => (
                        <EndMarker
                            key={`pace-${index}`}
                            cx={cx}
                            cy={cy}
                            index={index}
                            last={day - 1}
                        />
                    )}
                    activeDot={{
                        r: 4.5,
                        fill: "var(--series-accent)",
                        stroke: "var(--color-background)",
                        strokeWidth: 2,
                    }}
                    isAnimationActive={false}
                />
            </LineChart>
        </ResponsiveContainer>
    </div>
);
