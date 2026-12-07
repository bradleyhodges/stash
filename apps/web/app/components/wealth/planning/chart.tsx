"use client";

import {
    Area,
    EvilAreaChart,
    Grid,
    XAxis,
    YAxis,
} from "@repo/design-system/components/evilcharts/charts/area-chart";
import { ChartTooltip } from "@repo/design-system/components/evilcharts/ui/tooltip";
import type { JSX } from "react";
import { useMemo } from "react";
import { money } from "@/lib/wealth/format";

/** Stable axes and exact values make scenarios comparable at every screen width. */
export const PlanningChart = ({
    points,
    target,
    label,
    secondaryLabel,
    xLabel,
    currency,
}: {
    points: { x: number; value: number; secondary?: number }[];
    target?: number;
    label: string;
    secondaryLabel?: string;
    xLabel: string;
    currency: string;
}): JSX.Element | null => {
    const planningAmountFormatter = useMemo(
        () =>
            new Intl.NumberFormat("en-AU", {
                notation: "compact",
                style: "currency",
                currency,
                maximumFractionDigits: 1,
            }),
        [currency],
    );
    if (points.length < 2) return null;

    return (
        <figure
            className="min-w-0 space-y-4 py-2"
            aria-label={`${label}. Exact values are available in the projection table.`}
        >
            <EvilAreaChart
                data={points.map((point) => ({ ...point, target }))}
                config={{
                    value: {
                        label,
                        colors: { light: ["#114df7"], dark: ["#6b93ff"] },
                    },
                    secondary: {
                        label: secondaryLabel,
                        colors: { light: ["#64748b"], dark: ["#94a3b8"] },
                    },
                    target: {
                        label: "Target",
                        colors: { light: ["#b45309"], dark: ["#fbbf24"] },
                    },
                }}
                className="h-64 w-full sm:h-72"
                curveType="linear"
                animationType="none"
                chartProps={{
                    accessibilityLayer: true,
                    margin: { top: 12, right: 12, bottom: 4, left: 0 },
                }}
            >
                <Grid strokeOpacity={0.45} />

                <XAxis
                    dataKey="x"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    allowDecimals={false}
                    minTickGap={35}
                    tickFormatter={(value: number) => `${xLabel} ${value}`}
                />

                <YAxis
                    width={64}
                    tickFormatter={(value: number) =>
                        planningAmountFormatter.format(value)
                    }
                />

                <Area
                    dataKey="value"
                    variant="gradient"
                    strokeVariant="solid"
                    areaProps={{ dataKey: "value", strokeWidth: 2 }}
                />

                {secondaryLabel && (
                    <Area
                        dataKey="secondary"
                        strokeVariant="dashed"
                        areaProps={{
                            dataKey: "secondary",
                            fillOpacity: 0,
                            strokeWidth: 2,
                        }}
                    />
                )}

                {target !== undefined && (
                    <Area
                        dataKey="target"
                        strokeVariant="dashed"
                        areaProps={{
                            dataKey: "target",
                            fillOpacity: 0,
                            strokeWidth: 1,
                        }}
                    />
                )}

                <ChartTooltip
                    isAnimationActive={false}
                    content={({ active, payload }) => {
                        const point = payload?.[0]?.payload;
                        if (
                            !active ||
                            !point ||
                            typeof point.value !== "number"
                        )
                            return null;

                        return (
                            <div
                                role="status"
                                className="max-w-xs space-y-2 rounded-lg border border-kumo-line bg-background p-3 text-sm shadow-md"
                            >
                                <p className="font-medium">
                                    {xLabel} {point.x}
                                </p>

                                <p className="flex justify-between gap-5">
                                    <span>{label}</span>

                                    <strong className="tabular-nums">
                                        {money(point.value, currency)}
                                    </strong>
                                </p>

                                {secondaryLabel &&
                                    typeof point.secondary === "number" && (
                                        <p className="flex justify-between gap-5">
                                            <span>{secondaryLabel}</span>

                                            <strong className="tabular-nums">
                                                {money(
                                                    point.secondary,
                                                    currency,
                                                )}
                                            </strong>
                                        </p>
                                    )}
                            </div>
                        );
                    }}
                />
            </EvilAreaChart>

            <figcaption className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-0.5 w-5 bg-primary" />
                    {label} · {currency}
                </span>

                {secondaryLabel && (
                    <span className="flex items-center gap-2">
                        <span
                            aria-hidden="true"
                            className="w-5 border-t-2 border-dashed border-slate-500"
                        />

                        {secondaryLabel}
                    </span>
                )}

                {target !== undefined && (
                    <span className="flex items-center gap-2">
                        <span
                            aria-hidden="true"
                            className="w-5 border-t border-dashed border-amber-700"
                        />
                        Target {money(target, currency)}
                    </span>
                )}
            </figcaption>
        </figure>
    );
};
