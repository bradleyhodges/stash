import { cn } from "@repo/design-system/lib/utils";
import {
    IconPigMoney,
    IconSpacingHorizontal,
    IconTrendingUp,
} from "@tabler/icons-react";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { Skeleton } from "skullet/react";
import { TRANSIENT_SHAPE_ID } from "@/app/components/loading";
import { money, percent } from "@/lib/wealth/format";
import {
    type CashBuffer,
    monthName,
    monthSpan,
    type OverviewPeriods,
    type SavingsSummary,
    type SpendingPace,
    type UpcomingPayments,
} from "@/lib/wealth/overview";
import { InfoPopover } from "../shared/info-popover";
import type { MetricsItemProps } from "../shared/metrics";
import styles from "../shared/workspace-motion.module.css";

/** A source that may still be loading or may have failed. */
export interface PulseSource<T> {
    value: T | null;
    loading: boolean;
    failed: boolean;
}

/** Renders the overview's three pulse metrics from their independent bank activity sources. */
export const OverviewPulse = ({
    periods,
    currency,
    spent,
    savings,
    buffer,
    cash,
}: {
    periods: OverviewPeriods;
    currency: string;
    spent: SpendingSource;
    savings: PulseSource<SavingsSummary>;
    buffer: PulseSource<CashBuffer>;
    cash: number;
    upcoming: PulseSource<UpcomingPayments>;
}): ReactElement => {
    const amount = (value: number) => money(value, currency, true);

    return (
        <OverviewMetrics
            items={[
                spendingMetric(spent, periods, amount),
                savingsMetric(
                    savings,
                    monthSpan(periods.baseline),
                    !!spent.value?.pace,
                    amount,
                ),
                cashBufferMetric(buffer, cash, amount),
            ]}
        />
    );
};

/**
 * Chooses a tile's value for a source's loading, failed and ready states.
 *
 * @param source - The source state.
 * @param sample - A formatted example in the unit used by this tile.
 * @param ready - Renders the value once it is available.
 * @returns The tile value.
 */
const tileValue = <T,>(
    source: PulseSource<T>,
    sample: string,
    ready: (value: T) => ReactNode,
): ReactNode => {
    const value =
        source.failed || source.value === null
            ? "Not available"
            : ready(source.value);
    return (
        <Skeleton
            id={TRANSIENT_SHAPE_ID}
            loading={source.loading}
            label="Loading value"
        >
            {source.loading ? sample : value}
        </Skeleton>
    );
};

/**
 * Chooses a tile's supporting sentence for a source's states.
 *
 * @param source - The source state.
 * @param failed - The sentence shown when the source failed.
 * @param ready - Describes the value once it is available.
 * @returns The sentence, or undefined while loading.
 */
const tileDetail = <T,>(
    source: PulseSource<T>,
    failed: string,
    ready: (value: T | null) => string,
): string | undefined => {
    if (source.loading) return undefined;

    if (source.failed) return failed;

    return ready(source.value);
};

type PulseMetric = MetricsItemProps & {
    icon: typeof IconTrendingUp;
    trendDirection: "good" | "bad" | "neutral";
};
type SpendingSource = PulseSource<{
    outflow: number;
    pace: SpendingPace | null;
}>;
type FormatAmount = (value: number) => string;

/** Describes month-to-date spending using the dashboard's existing comparison thresholds. */
const describeSpendingPace = (
    pace: SpendingPace | null | undefined,
    periods: OverviewPeriods,
    amount: FormatAmount,
): string => {
    if (!pace) return `Since 1 ${monthName(periods.current.from)}`;

    // Two months without spending have no useful comparison yet.
    if (pace.spent === 0 && pace.previousToDate === 0)
        return "No spending recorded yet";

    if (Math.abs(pace.difference) < 1)
        return `Level with this point in ${monthName(periods.previous.from)}`;

    // Use the previous month's spending to decide between a dollar and percentage comparison.
    const change = pace.previousToDate
        ? pace.difference / pace.previousToDate
        : null;
    if (change === null || Math.abs(change) > 0.5 || pace.spent < 300)
        return `${amount(Math.abs(pace.difference))} ${pace.difference > 0 ? "more" : "less"} this month`;

    return `${change > 0 ? "+" : "-"}${(Math.abs(change) * 100).toFixed(2)}% this month`;
};

/** Classifies spending outside the five-percent tolerance for months with comparable activity. */
const spendingDirection = (
    pace: SpendingPace | null | undefined,
): PulseMetric["trendDirection"] => {
    if (!pace || pace.spent === 0 || pace.previousToDate === 0)
        return "neutral";
    if (pace.spent > pace.previousToDate * 1.05) return "bad";
    if (pace.spent < pace.previousToDate * 0.95) return "good";

    return "neutral";
};

/** Combines posted spending and the prior month's pace for the spending tile. */
const spendingMetric = (
    spent: SpendingSource,
    periods: OverviewPeriods,
    amount: FormatAmount,
): PulseMetric => ({
    label: "Spent this month",
    value: tileValue(spent, amount(1234), (value) => amount(value.outflow)),
    icon: IconTrendingUp,
    detail: tileDetail(spent, "Bank activity could not be loaded", (value) =>
        describeSpendingPace(value?.pace, periods, amount),
    ),
    trendDirection: spendingDirection(spent.value?.pace),
});

/** Shows baseline savings and colours the comparison once the spending pace is available. */
const savingsMetric = (
    savings: PulseSource<SavingsSummary>,
    span: string,
    hasPace: boolean,
    amount: FormatAmount,
): PulseMetric => {
    const kept = savings.value?.kept;
    let trendDirection: PulseMetric["trendDirection"] = "neutral";

    if (hasPace && kept !== undefined) {
        if (kept <= 0) trendDirection = "bad";
        else if (kept > 0) trendDirection = "good";
    }

    return {
        label: "Savings rate",
        value: tileValue(savings, percent(12.3, 1), (value) =>
            value.rate === null
                ? "Not available"
                : percent(value.rate * 100, 1),
        ),
        icon: IconPigMoney,
        detail: tileDetail(
            savings,
            "Bank activity could not be loaded",
            (value) => {
                if (!value) return "Needs a month of bank history";

                return value.kept >= 0
                    ? `${amount(value.kept)} left after expenses in ${span}`
                    : `${amount(-value.kept)} over-spent in ${span}`;
            },
        ),
        trendDirection,
        help: `This is the total share of income you received in ${span || "the last three complete months"} versus the amount you spent in that same period. Income paid into accounts that are not connected is not counted.`,
    };
};

/** Shows months of cover, falling back to available cash when spending history is insufficient. */
const cashBufferMetric = (
    buffer: PulseSource<CashBuffer>,
    cash: number,
    amount: FormatAmount,
): PulseMetric => {
    const emergencyFundTargetConfigured = 6; // TODO: Get this from the user's settings
    const monthlySpending = buffer.value?.monthlySpending;

    return {
        label: "Cash buffer",
        value: tileValue(buffer, "3.0 months", (value) =>
            value.months === null
                ? amount(cash)
                : `${value.months.toFixed(1)} months`,
        ),
        icon: IconSpacingHorizontal,
        detail: tileDetail(
            buffer,
            "Bank activity could not be loaded",
            () =>
                `Your current target is ${emergencyFundTargetConfigured} months`,
        ),
        trendDirection: "neutral",
        help:
            buffer.failed || !buffer.value
                ? undefined
                : monthlySpending == null
                  ? "Spending history is insufficient to estimate months of cover. This shows the cash available in bank accounts without a linked loan."
                  : `Months of cover divide your ${amount(cash)} in available cash by your average monthly spending of ${amount(monthlySpending)}.`,
    };
};

/** Use the same tiles and typography as the dashboard without mounting a second set of loaders. */
export const PulseSample = (): ReactElement => (
    <OverviewMetrics
        items={[
            {
                label: "Spent this month",
                value: "$1,234",
                icon: IconTrendingUp,
                trendDirection: "neutral",
                detail: "Compared with last month",
            },
            {
                label: "Savings rate",
                value: "12.3%",
                icon: IconPigMoney,
                trendDirection: "neutral",
                detail: "Average monthly savings",
            },
            {
                label: "Cash buffer",
                value: "3.0 months",
                icon: IconSpacingHorizontal,
                trendDirection: "neutral",
                detail: "Months of spending",
            },
        ]}
    />
);

/** Stack the tiles when the available column leaves too little room for an amount. */
const OverviewMetrics = ({
    items,
    className,
    ...props
}: ComponentProps<"dl"> & {
    items?: PulseMetric[];
}): ReactElement => (
    <dl
        className={cn(
            styles.metrics,
            "flex flex-col items-stretch gap-3 @min-[44rem]:flex-row",
            className,
        )}
        {...props}
    >
        {items?.map((item) => (
            <div
                className={cn(
                    "flex min-w-0 flex-1 items-center gap-4 rounded-xl bg-accent p-4 @min-[52rem]:p-5",
                    className,
                )}
                key={item.label}
            >
                {item?.icon && (
                    <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white">
                        <item.icon stroke={2} className="size-6" />
                    </div>
                )}

                <div className="flex min-w-0 flex-col gap-0">
                    {item?.label && (
                        <dt className="relative flex h-full max-h-3 min-h-[unset]! shrink-0 grow-0 flex-row items-center gap-0 overflow-visible text-sm font-normal text-kumo-subtle">
                            {item?.label}

                            {item?.help && (
                                <InfoPopover
                                    title={item?.label}
                                    className="text-gray-400"
                                >
                                    {item?.help}
                                </InfoPopover>
                            )}
                        </dt>
                    )}

                    {item?.value && (
                        <dd
                            className={cn(
                                item?.valueClassName,
                                "mt-2.25 truncate text-xl leading-none font-bold tracking-tight text-ellipsis tabular-nums",
                            )}
                        >
                            {item?.value}
                        </dd>
                    )}

                    {item?.detail && (
                        <p
                            className={cn(
                                "mt-1 truncate text-xs leading-5 font-medium text-pretty text-ellipsis text-kumo-subtle",
                                item?.trendDirection === "good" &&
                                    "text-green-800",
                                item?.trendDirection === "bad" &&
                                    "text-red-800",
                                item?.trendDirection === "neutral" &&
                                    "font-normal! text-gray-600",
                            )}
                        >
                            {item?.detail}
                        </p>
                    )}
                </div>
            </div>
        ))}
    </dl>
);
