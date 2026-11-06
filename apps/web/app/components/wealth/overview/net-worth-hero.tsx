"use client";

import { NumberTicker } from "@repo/design-system/components/magic/number-ticker";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconChartLine,
    IconTrendingDown,
    IconTrendingUp,
} from "@tabler/icons-react";
import { useEffect, useId, useMemo, useState } from "react";
import { TextMorph } from "torph/react";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import {
    type BalanceSheet,
    NET_WORTH_RANGES,
    type NetWorthRange,
    netWorthTrend,
} from "@/lib/wealth/overview";
import type { Snapshot } from "@/lib/wealth/types";
import { InfoPopover } from "../shared/info-popover";
import { SectionTitle } from "../shared/section";
import { TextLink } from "../shared/text-link";
import { ToneBadge } from "../shared/visuals";
import { NetWorthPlot } from "./charts";

/**
 * A compact segmented control for the chart period.
 *
 * Buttons expose their state through `aria-pressed` and name the region they
 * control, matching the history page's period selector.
 *
 * @param props.value - The selected period.
 * @param props.onChange - Selects a period.
 * @param props.controls - The id of the chart region being controlled.
 */
const RangeToggle = ({
    value,
    onChange,
    controls,
    className,
}: {
    value: NetWorthRange;
    onChange: (range: NetWorthRange) => void;
    controls: string;
    className?: string;
}) => (
    <div
        role="group"
        aria-label="Net worth period"
        className={cn("flex rounded-xl bg-accent p-0.5", className)}
    >
        {NET_WORTH_RANGES.map((range) => (
            <button
                key={range.value}
                type="button"
                aria-pressed={value === range.value}
                aria-controls={controls}
                onClick={() => onChange(range.value)}
                className={cn(
                    "h-7.5 font-sans! min-h-[unset]! 2xl:min-w-12.5 min-w-11 rounded-md px-2.5 text-xs font-semibold transition-[color,background-color] duration-150 focus-visible:outline-2 focus-visible:outline-primary",
                    value === range.value
                        ? "bg-white text-black"
                        : "text-kumo-subtle hover:text-foreground hover:bg-gray-300/30",
                )}
            >
                {range.label}
                <span className="sr-only">, {range.description}</span>
            </button>
        ))}
    </div>
);

/**
 * The overview's lead section: net worth, its trend and what makes it up.
 *
 * The headline uses the live summary total. History includes all saved totals,
 * with quality notices and no gain/loss claims for incomplete periods.
 *
 * @param props.netWorth - The current net-worth total.
 * @param props.incomplete - Whether some balances are missing or stale.
 * @param props.snapshots - Saved snapshots for the trend.
 * @param props.partial - Whether older snapshots exist beyond those loaded.
 * @param props.sheet - What is owned and owed, by category.
 * @param props.currency - The reporting currency.
 */
export const NetWorthHero = ({
    netWorth,
    incomplete,
    snapshots,
    partial,
    sheet,
    currency,
}: {
    netWorth: number;
    incomplete: boolean;
    snapshots: Snapshot[];
    partial: boolean;
    sheet: BalanceSheet;
    currency: string;
}) => {
    const [range, setRange] = useState<NetWorthRange>("all");
    const [netWorthParts, setNetWorthParts] = useState<string[]>([
        money(netWorth, currency, true)
            ?.replace(/[^0-9,]/g, "")
            ?.split(".")[0]
            // Replace the numbers with zeros
            .replace(/[0-9]/g, "0"),
        "00",
    ]);
    const chart = useId();

    // Headline and query updates must not restart an unchanged chart's reveal.
    const trend = useMemo(
        () => netWorthTrend(snapshots, range, currency),
        [snapshots, range, currency],
    );
    const hasHistory =
        range === "all" ||
        netWorthTrend(snapshots, "all", currency).points.length > 0;
    const change = trend.change;
    const falling = (change?.amount ?? 0) < 0;
    const netWorthValue = money(netWorth, currency, false)
        // Strip any non-numeric characters
        ?.replace(/[^0-9.,]/g, "");

    // Depend on the formatted value, not a fresh array that schedules itself again.
    useEffect(() => {
        const timeout = setTimeout(() => {
            setNetWorthParts(netWorthValue.split("."));
        }, 400);

        return () => clearTimeout(timeout);
    }, [netWorthValue]);

    return (
        <section className="w-full space-y-5">
            <div className="flex flex-col 2xl:flex-row 2xl:gap-2 gap-4 2xl:justify-between 2xl:items-center">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1">
                        <SectionTitle className="font-medium text-kumo-subtle">
                            Your net worth
                        </SectionTitle>
                        <InfoPopover
                            className="text-gray-400"
                            title="Net worth"
                        >
                            Everything you own, including super, less everything
                            you owe. Debts linked to an asset are counted once.
                            The chart connects saved snapshots in {currency} on
                            their actual dates, so changes include deposits and
                            withdrawals; they are not investment returns. Totals
                            with missing or older values remain visible, but are
                            not used for change comparisons. Other currencies
                            are excluded until conversion is available.
                        </InfoPopover>
                    </div>

                    <div className="flex flex-row gap-4 items-center">
                        <p className="text-4xl leading-none font-semibold tracking-[-0.055em] sm:text-5xl">
                            $
                            <TextMorph className="text-inherit leading-inherit tracking-[-0.055em]">
                                {netWorthParts[0]}
                            </TextMorph>
                            <span className="text-kumo-subtle text-2xl tracking-[-0.035em]">
                                .
                                <NumberTicker
                                    value={Number(netWorthParts[1])?.toFixed(2)}
                                    startValue="00"
                                    className="text-inherit leading-inherit tracking-[-0.035em]"
                                />
                            </span>
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-sm">
                            {change && (
                                <>
                                    <ToneBadge
                                        tone={falling ? "amber" : "green"}
                                    >
                                        {falling ? (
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
                                        {change.amount === 0
                                            ? "No change"
                                            : `${falling ? "−" : "+"}${money(Math.abs(change.amount), currency, true)}${change.percent === null ? "" : ` (${percent(Math.abs(change.percent))})`}`}
                                    </ToneBadge>
                                    <span className="text-kumo-subtle">
                                        since {dateLabel(change.from)}
                                    </span>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <RangeToggle
                    value={range}
                    onChange={setRange}
                    controls={chart}
                />
            </div>

            <div className="flex-1 space-y-5">
                <div id={chart}>
                    {trend.points.length > 1 ? (
                        <>
                            <NetWorthPlot
                                points={trend.points}
                                currency={currency}
                                range={range}
                            />

                            <p className="sr-only">
                                {change
                                    ? `Net worth moved from ${money(trend.points[0]?.value, currency, true)} on ${dateLabel(change.from)} to ${money(trend.points.at(-1)?.value, currency, true)} on ${dateLabel(change.to)}.`
                                    : `Saved totals run from ${dateLabel(trend.points[0]?.date)} to ${dateLabel(trend.points.at(-1)?.date)} and include missing or older values.`}
                            </p>
                        </>
                    ) : (
                        <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-kumo-line bg-kumo-tint/20 px-6 text-center sm:min-h-64">
                            <span className="rounded-xl bg-blue-50 p-3 text-blue-600 dark:bg-blue-950 dark:text-blue-300">
                                <IconChartLine
                                    className="size-6"
                                    aria-hidden="true"
                                />
                            </span>

                            <p className="text-sm font-medium">
                                {trend.points.length
                                    ? "Your first saved total"
                                    : hasHistory && range !== "all"
                                      ? "No snapshots in this period"
                                      : "Your history is starting"}
                            </p>

                            <p className="max-w-sm text-sm leading-5 text-kumo-subtle">
                                {hasHistory &&
                                range !== "all" &&
                                !trend.points.length
                                    ? "Choose a longer period to see more of your recorded history."
                                    : "Stash saves your net worth each day. A chart appears once there are two saved dates."}
                            </p>
                        </div>
                    )}

                    {/* {trend.incomplete && (
                        <p className="mt-3 text-sm leading-5 text-kumo-subtle">
                            Saved totals include missing or older values. Change
                            is unavailable for this period. Update your account
                            balances and valuations to improve future snapshots.
                        </p>
                    )} */}
                    {/* {partial && (
                        <p className="mt-3 text-sm text-kumo-subtle">
                            Showing recent snapshots.{" "}
                            <TextLink href="/history">
                                Open history for older records
                            </TextLink>
                        </p>
                    )} */}
                </div>
            </div>
        </section>
    );
};
