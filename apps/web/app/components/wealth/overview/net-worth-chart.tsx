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
import { type ReactNode, useId, useMemo, useState } from "react";

import { dateLabel, money } from "@/lib/wealth/format";
import { type HistoryRange, snapshotSeries } from "@/lib/wealth/presentation";
import type { Snapshot } from "@/lib/wealth/types";

import { Section, SectionContent } from "../shared/section";
import { ToneBadge } from "../shared/visuals";

export function NetWorthChart({
    snapshots,
    currency,
    partial,
    sectionHeader,
}: {
    snapshots: Snapshot[];
    currency: string;
    partial: boolean;
    sectionHeader: ReactNode;
}) {
    const [range, setRange] = useState<HistoryRange>("all");
    const id = useId();
    const amountFormatter = useMemo(
        () =>
            new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency,
                notation: "compact",
                maximumFractionDigits: 1,
            }),
        [currency],
    );
    const history = snapshotSeries(snapshots, range, currency);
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
                        <p className="text-sm text-kumo-subtle">
                            Latest complete snapshot · {currency}
                        </p>
                        <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                            {last
                                ? money(last.value, currency)
                                : "Not recorded"}
                        </p>
                        {last && (
                            <p className="mt-1 text-sm text-kumo-subtle">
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
                                        netWorthDateFormatter.format(value)
                                    }
                                />
                                <YAxis
                                    width={68}
                                    tickFormatter={amountFormatter.format}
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
                                                    {money(
                                                        point.value,
                                                        currency,
                                                    )}
                                                </p>
                                            </div>
                                        );
                                    }}
                                />
                                <Area dataKey="value" variant="hatched">
                                    <Dot />
                                </Area>
                            </EvilAreaChart>
                            <NetWorthChange
                                change={change}
                                currency={currency}
                                count={history.length}
                                firstDate={first?.date}
                                lastDate={last?.date}
                            />
                        </>
                    ) : (
                        <div className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-kumo-line bg-kumo-tint/20 px-6 text-center">
                            <span className="rounded-xl bg-blue-50 p-3 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                                <IconChartLine
                                    className="size-6"
                                    aria-hidden="true"
                                />
                            </span>
                            <p className="text-sm font-medium">
                                {history.length
                                    ? "Your first saved total"
                                    : range === "all"
                                      ? "Your history is starting"
                                      : "No snapshots in this period"}
                            </p>
                            <p className="max-w-sm text-sm leading-5 text-kumo-subtle">
                                {range === "all"
                                    ? "Stash saves your net worth automatically each day. A trend will appear once there are two complete dates."
                                    : "Try a longer period to see more of your recorded history."}
                            </p>
                        </div>
                    )}
                </div>
                {partial && (
                    <p className="text-sm text-kumo-subtle">
                        Showing the snapshots loaded on this page. Open history
                        for older records.
                    </p>
                )}
            </SectionContent>
        </Section>
    );
}

const netWorthDateFormatter = new Intl.DateTimeFormat("en-AU", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
});

function NetWorthChange({
    change,
    currency,
    count,
    firstDate,
    lastDate,
}: {
    change: number | null;
    currency: string;
    count: number;
    firstDate?: string;
    lastDate?: string;
}) {
    return (
        <div className="flex flex-wrap items-center gap-2 border-t border-kumo-line pt-4 text-sm">
            <ToneBadge tone={(change ?? 0) < 0 ? "amber" : "green"}>
                {(change ?? 0) < 0 ? (
                    <IconTrendingDown className="size-3.5" aria-hidden="true" />
                ) : (
                    <IconTrendingUp className="size-3.5" aria-hidden="true" />
                )}
                {change === 0
                    ? "No change"
                    : `${(change ?? 0) > 0 ? "+" : ""}${money(change, currency)}`}
            </ToneBadge>
            <span className="text-kumo-subtle">
                Across {count} snapshots · {dateLabel(firstDate)} to{" "}
                {dateLabel(lastDate)}
            </span>
        </div>
    );
}
