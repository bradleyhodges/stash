import { cn } from "@repo/design-system/lib/utils";
import {
    IconPigMoney,
    IconSpacingHorizontal,
    IconTrendingUp,
} from "@tabler/icons-react";
import type { ComponentProps, ReactNode } from "react";
import { Skeleton } from "skullet/react";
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
        <Skeleton loading={source.loading} label="Loading value">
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

/**
 * The month's vital signs: spending pace, savings rate, cash buffer and bills due.
 *
 * Every figure carries its comparison, because a number without a reference
 * point says little about whether things are going well.
 *
 * @param props.periods - The comparison windows.
 * @param props.currency - The reporting currency.
 * @param props.spent - Spending this month and its pace against last month.
 * @param props.savings - The baseline savings summary.
 * @param props.buffer - Cash measured against typical monthly spending.
 * @param props.cash - Cash in standalone bank accounts.
 * @param props.upcoming - Scheduled payments over the next fortnight.
 */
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
    spent: PulseSource<{ outflow: number; pace: SpendingPace | null }>;
    savings: PulseSource<SavingsSummary>;
    buffer: PulseSource<CashBuffer>;
    cash: number;
    upcoming: PulseSource<UpcomingPayments>;
}) => {
    const amount = (value: number) => money(value, currency, true);
    const lastMonth = monthName(periods.previous.from);
    const span = monthSpan(periods.baseline);
    const emergencyFundTargetConfigured = 6; // TODO: Get this from the user's settings

    return (
        <OverviewMetrics
            items={[
                {
                    label: "Spent this month",
                    value: tileValue(spent, amount(1234), (value) =>
                        amount(value.outflow),
                    ),
                    icon: IconTrendingUp,
                    detail: tileDetail(
                        spent,
                        "Bank activity could not be loaded",
                        (value) => {
                            const pace = value?.pace;

                            // Without last month's daily series, describe the period only.
                            if (!pace)
                                return `Since 1 ${monthName(periods.current.from)}`;

                            // Two empty months are not "level"; there is simply nothing yet.
                            if (pace.spent === 0 && pace.previousToDate === 0)
                                return "No spending recorded yet";

                            if (Math.abs(pace.difference) < 1)
                                return `Level with this point in ${lastMonth}`;

                            // +/- XX.X% vs. last month
                            const difference = pace?.previousToDate
                                ? pace.spent / pace.previousToDate
                                : 0;

                            // If the difference is more than 50% or the total amount spent is less than $300, show the difference in dollars
                            if (
                                Math.abs(difference) > 0.5 ||
                                pace?.spent < 300
                            ) {
                                return `${amount(Math.abs(pace.difference))} ${pace.difference > 0 ? "more" : "less"} this month`;
                            }

                            return `${pace.difference > 0 ? "+" : "-"}${(difference * 100).toFixed(2)}% this month`;
                        },
                    ),
                    trendDirection: !spent?.value?.pace
                        ? "neutral"
                        : // Handle no spending or no previous month's data
                          spent?.value?.pace?.spent === 0 ||
                            spent?.value?.pace?.previousToDate === 0
                          ? "neutral"
                          : // Handle more spending than last month (leeway of 5%)
                            spent?.value?.pace?.spent >
                              spent?.value?.pace?.previousToDate * 1.05
                            ? "bad"
                            : // Handle less spending than last month (leeway of 5%)
                              spent?.value?.pace?.spent <
                                spent?.value?.pace?.previousToDate * 0.95
                              ? "good"
                              : "neutral",
                    // help: `Posted ${currency} spending since the first of the month, excluding transfers between your accounts, compared with the same number of days last month.`,
                },
                {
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

                    trendDirection: !spent?.value?.pace
                        ? "neutral"
                        : // Handle no previous month's data
                          !savings?.value
                          ? "neutral"
                          : // Handle more spending than came in
                            savings?.value?.kept <= 0
                            ? "bad"
                            : // Handle less spending than came in
                              savings?.value?.kept > 0
                              ? "good"
                              : "neutral",
                    help: `This is the total share of income you received in ${span ? span : "the last three complete months"} versus the amount you spent in that same period. Income paid into accounts that are not connected is not counted.`,
                },
                {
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
                        (_value) =>
                            `Your current target is ${emergencyFundTargetConfigured} months`,
                    ),
                    trendDirection: "neutral",
                    help: `This is ${
                        buffer?.value?.monthlySpending == null
                            ? "the amount of cash you have in your bank accounts that are not linked to a loan, divided by your average monthly spending in the last three complete months."
                            : `worked out by considering the ${amount(cash)} left in your bank accounts after your spending of ~${amount(buffer?.value?.monthlySpending)} in a typical month.`
                    }`,
                },
            ]}
        />
    );
};

const OverviewMetrics = ({
    items,
    className,
    ...props
}: ComponentProps<"dl"> & {
    items?: (MetricsItemProps & {
        icon: typeof IconTrendingUp;
        trendDirection: "good" | "bad" | "neutral";
    })[];
}) => {
    return (
        <dl
            className={cn(
                styles.metrics,
                "flex flex-row items-stretch gap-3",
                className,
            )}
            {...props}
        >
            {items?.map((item) => (
                <div
                    className={cn(
                        "flex min-w-0 flex-1 flex-row items-center gap-4 rounded-xl bg-accent p-4 lg:p-5",
                        className,
                    )}
                    key={item.label}
                >
                    {item?.icon && (
                        <div className="flex size-12 items-center justify-center rounded-xl bg-white">
                            <item.icon stroke={2} className="size-6" />
                        </div>
                    )}

                    <div className="flex flex-col gap-0">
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
};
