"use client";

import {
    Area,
    Dot,
    EvilAreaChart,
    Grid,
    XAxis,
    YAxis,
} from "@repo/design-system/components/evilcharts/charts/area-chart";
import { ChartTooltip } from "@repo/design-system/components/evilcharts/ui/tooltip";
import {
    IconChartLine,
    IconTrendingDown,
    IconTrendingUp,
} from "@tabler/icons-react";
import { type ReactNode, useId, useState } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import { type HistoryRange, snapshotSeries } from "@/lib/wealth/presentation";
import type { Snapshot } from "@/lib/wealth/types";
import { Section, SectionContent } from "../shared/section";
import { ToneBadge } from "../shared/visuals";

const compactMoney = (value: number) =>
    new Intl.NumberFormat("en-AU", {
        style: "currency",
        currency: "AUD",
        notation: "compact",
        maximumFractionDigits: 1,
    }).format(value);

export function NetWorthChart({
    snapshots,
    partial,
    sectionHeader,
}: {
    snapshots: Snapshot[];
    partial: boolean;
    sectionHeader: ReactNode;
}) {
    const [range, setRange] = useState<HistoryRange>("all");
    const id = useId();
    const history = snapshotSeries(snapshots, range);
    const first = history[0];
    const last = history.at(-1);
    const change =
        first && last && history.length > 1 ? last.value - first.value : null;
    return (
        <Section>
            {sectionHeader}
            <SectionContent>
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <p className="text-kumo-subtle text-sm">
                            Latest complete snapshot
                        </p>
                        <p className="mt-1 font-semibold text-3xl tabular-nums tracking-tight">
                            {last ? money(last.value) : "Not recorded"}
                        </p>
                        {last && (
                            <p className="mt-1 text-kumo-subtle text-sm">
                                {dateLabel(last.date)}
                            </p>
                        )}
                    </div>
                    <div
                        role="group"
                        aria-label="History period"
                        className="flex rounded-lg border border-kumo-line bg-kumo-tint/40 p-1"
                    >
                        {(
                            [
                                ["90d", "90 days"],
                                ["1y", "1 year"],
                                ["all", "All"],
                            ] as const
                        ).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={range === value}
                                aria-controls={id}
                                onClick={() => setRange(value)}
                                className={`min-h-10 min-w-12 rounded-md px-3 text-sm transition-[color,background-color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-primary motion-safe:active:scale-[0.96] ${range === value ? "bg-background font-semibold text-primary shadow-sm dark:text-blue-300" : "text-kumo-subtle hover:text-foreground"}`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <div id={id}>
                    {history.length > 1 ? (
                        <>
                            <EvilAreaChart
                                data={history}
                                config={{
                                    value: {
                                        label: "Net worth",
                                        colors: {
                                            light: ["#114df7"],
                                            dark: ["#6b93ff"],
                                        },
                                    },
                                }}
                                className="h-64 w-full sm:h-72"
                                curveType="linear"
                                animationType="none"
                                chartProps={{
                                    accessibilityLayer: true,
                                    margin: {
                                        top: 18,
                                        right: 10,
                                        bottom: 4,
                                        left: 0,
                                    },
                                }}
                            >
                                <Grid strokeOpacity={0.5} />
                                <XAxis
                                    dataKey="timestamp"
                                    type="number"
                                    scale="time"
                                    domain={["dataMin", "dataMax"]}
                                    minTickGap={40}
                                    tickFormatter={(value: number) =>
                                        new Intl.DateTimeFormat("en-AU", {
                                            month: "short",
                                            day: "numeric",
                                            timeZone: "UTC",
                                        }).format(value)
                                    }
                                />
                                <YAxis
                                    width={68}
                                    tickFormatter={compactMoney}
                                />
                                <ChartTooltip
                                    isAnimationActive={false}
                                    content={({ active, payload }) => {
                                        const point = payload?.[0]?.payload;
                                        if (
                                            !active ||
                                            !point ||
                                            typeof point.value !== "number" ||
                                            typeof point.date !== "string"
                                        )
                                            return null;
                                        return (
                                            <div className="rounded-lg border border-kumo-line bg-background p-3 text-sm shadow-md">
                                                <p className="text-kumo-subtle">
                                                    {dateLabel(point.date)}
                                                </p>
                                                <p className="mt-1 font-semibold tabular-nums">
                                                    {money(point.value)}
                                                </p>
                                            </div>
                                        );
                                    }}
                                />
                                <Area dataKey="value" variant="hatched">
                                    <Dot />
                                </Area>
                            </EvilAreaChart>
                            <div className="flex flex-wrap items-center gap-2 border-kumo-line border-t pt-4 text-sm">
                                <ToneBadge
                                    tone={(change ?? 0) < 0 ? "amber" : "green"}
                                >
                                    {(change ?? 0) < 0 ? (
                                        <IconTrendingDown
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <IconTrendingUp
                                            className="size-3.5"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {change === 0
                                        ? "No change"
                                        : `${(change ?? 0) > 0 ? "+" : ""}${money(change)}`}
                                </ToneBadge>
                                <span className="text-kumo-subtle">
                                    Across {history.length} snapshots ·{" "}
                                    {dateLabel(first?.date)} to{" "}
                                    {dateLabel(last?.date)}
                                </span>
                            </div>
                        </>
                    ) : (
                        <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg border border-kumo-line border-dashed bg-kumo-tint/20 px-6 text-center">
                            <span className="rounded-xl bg-blue-50 p-3 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                                <IconChartLine
                                    className="size-6"
                                    aria-hidden="true"
                                />
                            </span>
                            <p className="font-medium text-sm">
                                {history.length
                                    ? "One point in your story"
                                    : range === "all"
                                      ? "Your history starts with a snapshot"
                                      : "No snapshots in this period"}
                            </p>
                            <p className="max-w-sm text-kumo-subtle text-sm leading-5">
                                {range === "all"
                                    ? "Record your current values using Record snapshot above. Two complete dates are needed to show a trend."
                                    : "Try a longer period to see more of your recorded history."}
                            </p>
                        </div>
                    )}
                </div>
                {partial && (
                    <p className="text-kumo-subtle text-sm">
                        Showing the snapshots loaded on this page. Open history
                        for older records.
                    </p>
                )}
            </SectionContent>
        </Section>
    );
}
