import type { ReactNode } from "react";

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

import { Metrics } from "../shared/metrics";
import { relativePhrase } from "./dates";

/** A source that may still be loading or may have failed. */
export interface PulseSource<T> {
    value: T | null;
    loading: boolean;
    failed: boolean;
}

/** A value-sized placeholder that keeps each tile's height while loading. */
const Pending = () => (
    <span
        aria-hidden="true"
        className="inline-block h-7 w-24 rounded bg-kumo-tint align-middle motion-safe:animate-pulse"
    />
);

/**
 * Chooses a tile's value for a source's loading, failed and ready states.
 *
 * @param source - The source state.
 * @param ready - Renders the value once it is available.
 * @returns The tile value.
 */
const tileValue = <T,>(
    source: PulseSource<T>,
    ready: (value: T) => ReactNode,
): ReactNode => {
    if (source.loading) return <Pending />;

    if (source.failed || source.value === null) return "Not available";

    return ready(source.value);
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
    upcoming,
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

    return (
        <Metrics
            items={[
                {
                    label: "Spent this month",
                    value: tileValue(spent, (value) => amount(value.outflow)),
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

                            return `${amount(Math.abs(pace.difference))} ${pace.difference > 0 ? "more" : "less"} than by this day in ${lastMonth}`;
                        },
                    ),
                    help: `Posted ${currency} spending since the first of the month, excluding transfers between your accounts, compared with the same number of days last month.`,
                },
                {
                    label: "Savings rate",
                    value: tileValue(savings, (value) =>
                        value.rate === null
                            ? "Not available"
                            : percent(value.rate * 100, 0),
                    ),
                    detail: tileDetail(
                        savings,
                        "Bank activity could not be loaded",
                        (value) => {
                            if (!value) return "Needs a month of bank history";

                            return value.kept >= 0
                                ? `${amount(value.kept)} left after spending in ${span}`
                                : `${amount(-value.kept)} more spent than received in ${span}`;
                        },
                    ),
                    help: "The share of incoming money that was not spent across the last three complete months. Income paid into accounts that are not connected is not counted.",
                },
                {
                    label: "Cash buffer",
                    value: tileValue(buffer, (value) =>
                        value.months === null
                            ? amount(cash)
                            : `${value.months.toFixed(1)} months`,
                    ),
                    detail: tileDetail(
                        buffer,
                        "Bank activity could not be loaded",
                        (value) =>
                            value?.monthlySpending == null
                                ? `${amount(cash)} in cash; typical spending not known yet`
                                : `${amount(cash)} against ${amount(value.monthlySpending)} in a typical month`,
                    ),
                    help: "Positive balances in bank accounts that are not linked to a loan, divided by average monthly spending across the last three complete months.",
                },
                {
                    label: "Due in the next 14 days",
                    value: tileValue(upcoming, (value) =>
                        amount(value.outgoing),
                    ),
                    detail: tileDetail(
                        upcoming,
                        "Your plan could not be loaded",
                        (value) => {
                            const outgoing =
                                value?.occurrences.filter(
                                    (row) => row.entry.direction === "expense",
                                ) ?? [];
                            const next = outgoing[0];

                            if (!value || !next) return "No scheduled payments";

                            return `${outgoing.length} ${outgoing.length === 1 ? "payment" : "payments"}; next is ${next.entry.name} ${relativePhrase(next.date, value.range.from)}`;
                        },
                    ),
                    help: `Bills, repayments and other scheduled outgoings from Budget, totalled in ${currency}. Planned dates are not payment confirmations.`,
                },
            ]}
        />
    );
};
