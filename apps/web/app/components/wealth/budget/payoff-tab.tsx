"use client";

import type {
    LoanPayoffDetails,
    PayoffProjection,
} from "@repo/database/budget/loan-payoff";
import {
    Area,
    EvilAreaChart,
    Grid,
    XAxis,
    YAxis,
} from "@repo/design-system/components/evilcharts/charts/area-chart";
import {
    ChartTooltip,
    ChartTooltipContent,
} from "@repo/design-system/components/evilcharts/ui/tooltip";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useEffect, useMemo, useState } from "react";
import {
    budgetPayoffComparison,
    payoffDuration,
} from "@/lib/wealth/budget-payoff";
import { dateLabel, money, percent } from "@/lib/wealth/format";
import { MoneyField } from "../forms/number-field";

const series = {
    minimum: {
        label: "Minimum",
        colors: { light: ["var(--muted-foreground)"] },
    },
    saved: {
        label: "Saved budget",
        colors: { light: ["var(--color-teal-600)"] },
    },
    proposed: { label: "New budget", colors: { light: ["var(--primary)"] } },
};

function payoffLabel(projection: PayoffProjection | null) {
    if (!projection) return "Unavailable";
    if (projection.status === "not-repaying") return "Not paying down";
    if (projection.status === "beyond-horizon") return "Over 50 years";
    return payoffDuration(projection.months ?? 0);
}

/** The comparison is a preview; the parent owns the budget draft and its dirty guard. */
export function BudgetPayoffTab({
    loan,
    asOf,
    currency,
    savedExtra,
    extra,
    onChange,
}: {
    loan: LoanPayoffDetails;
    asOf: string;
    currency: string;
    savedExtra: number;
    extra: number;
    onChange: (value: number) => void;
}) {
    const [amountText, setAmountText] = useState(String(extra));
    useEffect(() => {
        setAmountText((current) =>
            Number(current.replaceAll(",", "")) === extra
                ? current
                : String(extra),
        );
    }, [extra]);
    const comparison = useMemo(
        () => budgetPayoffComparison(loan, savedExtra, extra, asOf),
        [loan, savedExtra, extra, asOf],
    );
    const rows = [
        {
            key: "minimum",
            label:
                loan.minimumSource === "bank"
                    ? "Lender minimum"
                    : "Configured minimum",
            payment: loan.minimumMonthlyPayment,
            projection: comparison.minimum,
        },
        {
            key: "saved",
            label: "Saved budget",
            payment: comparison.savedPayment,
            projection: comparison.saved,
        },
        {
            key: "proposed",
            label: "New budget",
            payment: comparison.proposedPayment,
            projection: comparison.proposed,
        },
    ] as const;
    const savedInterest = comparison.saved?.interest;
    const proposedInterest = comparison.proposed?.interest;
    const savings =
        savedInterest !== null &&
        savedInterest !== undefined &&
        proposedInterest !== null &&
        proposedInterest !== undefined
            ? savedInterest - proposedInterest
            : null;
    const aboveMaturity =
        loan.loanEndDate &&
        comparison.proposed?.payoffDate &&
        comparison.proposed.payoffDate > loan.loanEndDate;
    return (
        <div className="space-y-5">
            <MoneyField
                name="extraMonthlyPayment"
                label="Extra each month"
                currency={currency}
                value={amountText}
                max={1_000_000_000}
                required={false}
                hint={`Added to your configured ${money(loan.scheduledMonthlyPayment, currency)} monthly payment. Set to zero to remove.`}
                onInput={(event) => {
                    setAmountText(event.currentTarget.value);
                    const value = Number(
                        event.currentTarget.value.replaceAll(",", ""),
                    );
                    if (Number.isFinite(value)) onChange(value);
                }}
            />
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="text-kumo-subtle">
                    Remaining balance{" "}
                    <strong className="ml-1 font-medium text-foreground tabular-nums">
                        {money(loan.balance, currency)}
                    </strong>
                </span>
                <span className="text-kumo-subtle">
                    {loan.annualRate === null
                        ? "Rate unavailable"
                        : `${percent(loan.annualRate * 100, 2)} p.a.${loan.rateType === "VARIABLE" ? " · variable" : loan.rateType === "FIXED" ? " · fixed" : ""}`}
                </span>
            </div>
            {comparison.issue ? (
                <p className="rounded-md bg-muted p-3 text-sm">
                    {comparison.issue}
                </p>
            ) : (
                <>
                    <figure
                        aria-label="Remaining loan balance at minimum, saved and proposed monthly payments"
                        className="space-y-3"
                    >
                        <EvilAreaChart
                            config={series}
                            data={comparison.chart}
                            animationType="none"
                            className="aspect-auto h-52 w-full sm:h-60"
                            chartProps={{
                                accessibilityLayer: true,
                                margin: {
                                    top: 8,
                                    right: 8,
                                    bottom: 0,
                                    left: 0,
                                },
                            }}
                        >
                            <Grid vertical={false} />
                            <XAxis
                                dataKey="month"
                                type="number"
                                domain={[0, comparison.horizon]}
                                tickCount={5}
                                tickFormatter={(value) =>
                                    String(
                                        Number(asOf.slice(0, 4)) +
                                            Math.round(Number(value) / 12),
                                    )
                                }
                            />
                            <YAxis
                                width={54}
                                domain={[0, comparison.ceiling]}
                                tickCount={4}
                                tickFormatter={(value) =>
                                    new Intl.NumberFormat("en-AU", {
                                        style: "currency",
                                        currency,
                                        notation: "compact",
                                        maximumFractionDigits: 0,
                                    }).format(Number(value))
                                }
                            />
                            <ChartTooltip
                                content={
                                    <ChartTooltipContent
                                        labelFormatter={(_label, payload) => {
                                            const month = Number(
                                                payload[0]?.payload?.month ?? 0,
                                            );
                                            const date = new Date(
                                                `${asOf}T12:00:00Z`,
                                            );
                                            date.setUTCMonth(
                                                date.getUTCMonth() + month,
                                            );
                                            return date.toLocaleDateString(
                                                "en-AU",
                                                {
                                                    month: "short",
                                                    year: "numeric",
                                                    timeZone: "UTC",
                                                },
                                            );
                                        }}
                                        formatter={(value, name) => (
                                            <div className="flex w-full justify-between gap-5">
                                                <span>
                                                    {series[
                                                        name as keyof typeof series
                                                    ]?.label ?? name}
                                                </span>
                                                <span className="font-medium tabular-nums">
                                                    {money(
                                                        Number(value),
                                                        currency,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                    />
                                }
                            />
                            {rows.map((row) => (
                                <Area
                                    key={row.key}
                                    dataKey={row.key}
                                    areaProps={{
                                        dataKey: row.key,
                                        fill: "none",
                                        fillOpacity: 0,
                                        strokeWidth:
                                            row.key === "proposed" ? 2.5 : 1.8,
                                        strokeDasharray:
                                            row.key === "minimum"
                                                ? "2 4"
                                                : undefined,
                                        dot: false,
                                        activeDot: { r: 3 },
                                    }}
                                />
                            ))}
                        </EvilAreaChart>
                        <figcaption className="text-kumo-subtle text-xs">
                            Remaining balance · next{" "}
                            {payoffDuration(comparison.horizon)}
                        </figcaption>
                    </figure>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs sm:text-sm">
                            <caption className="sr-only">
                                Monthly payment, payoff time and remaining
                                interest for each scenario
                            </caption>
                            <thead className="text-kumo-subtle">
                                <tr className="border-kumo-line border-b">
                                    <th className="py-2 font-medium">
                                        Payment
                                    </th>
                                    <th className="px-2 py-2 text-right font-medium">
                                        Monthly
                                    </th>
                                    <th className="px-2 py-2 text-right font-medium">
                                        Paid off in
                                    </th>
                                    <th className="py-2 text-right font-medium">
                                        Interest
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row) => (
                                    <tr
                                        key={row.key}
                                        className="border-kumo-line border-b last:border-0"
                                    >
                                        <th
                                            scope="row"
                                            className="py-3 font-medium"
                                        >
                                            <span className="inline-flex items-center gap-2">
                                                <span
                                                    aria-hidden="true"
                                                    className="w-4 shrink-0 border-t-2"
                                                    style={{
                                                        borderColor:
                                                            series[row.key]
                                                                .colors
                                                                .light[0],
                                                        borderTopStyle:
                                                            row.key ===
                                                            "minimum"
                                                                ? "dotted"
                                                                : "solid",
                                                    }}
                                                />
                                                {row.label}
                                            </span>
                                        </th>
                                        <td className="px-2 text-right tabular-nums">
                                            {money(row.payment, currency)}
                                        </td>
                                        <td
                                            className="px-2 text-right tabular-nums"
                                            title={
                                                row.projection?.payoffDate
                                                    ? dateLabel(
                                                          row.projection
                                                              .payoffDate,
                                                      )
                                                    : undefined
                                            }
                                        >
                                            {payoffLabel(row.projection)}
                                        </td>
                                        <td className="text-right tabular-nums">
                                            {row.projection?.interest ===
                                                null || !row.projection
                                                ? "—"
                                                : money(
                                                      row.projection.interest,
                                                      currency,
                                                      true,
                                                  )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {savings !== null && Math.abs(savings) >= 1 && (
                        <p className="text-sm">
                            {money(Math.abs(savings), currency, true)}{" "}
                            {savings > 0 ? "less" : "more"} remaining interest
                            than your saved budget.
                        </p>
                    )}
                    {comparison.proposed?.status === "not-repaying" && (
                        <p role="status" className="text-destructive text-sm">
                            This payment does not cover the estimated monthly
                            interest. The balance will not pay down.
                        </p>
                    )}
                    {loan.minimumMonthlyPayment !== null &&
                        comparison.proposedPayment <
                            loan.minimumMonthlyPayment && (
                            <p className="text-destructive text-sm">
                                The new budget is below the{" "}
                                {loan.minimumSource === "bank"
                                    ? "lender’s"
                                    : "configured"}{" "}
                                minimum of{" "}
                                {money(loan.minimumMonthlyPayment, currency)}{" "}
                                per month.
                            </p>
                        )}
                    {aboveMaturity && (
                        <p className="text-kumo-subtle text-sm">
                            At this rate, payoff would extend beyond the loan’s{" "}
                            {dateLabel(loan.loanEndDate)} end date.
                        </p>
                    )}
                    {loan.balance !== null &&
                        loan.balance > 0 &&
                        comparison.suggestionBase > 0 && (
                            <section
                                className="space-y-2 border-kumo-line border-t pt-4"
                                aria-label="Payment comparisons"
                            >
                                <p className="font-medium text-sm">
                                    Try a higher payment
                                </p>
                                <p className="text-kumo-subtle text-xs">
                                    Compared with{" "}
                                    {money(comparison.suggestionBase, currency)}{" "}
                                    per month, the higher of your saved payment
                                    and minimum.
                                </p>
                                <table className="w-full text-left text-xs sm:text-sm">
                                    <thead className="text-kumo-subtle">
                                        <tr>
                                            <th className="py-2 font-medium">
                                                Increase
                                            </th>
                                            <th className="py-2 text-right font-medium">
                                                Monthly
                                            </th>
                                            <th className="px-2 py-2 text-right font-medium">
                                                Paid off in
                                            </th>
                                            <th className="py-2 text-right font-medium">
                                                Interest saved*
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {comparison.suggestions.map(
                                            (suggestion) => (
                                                <tr
                                                    key={suggestion.percent}
                                                    className="border-kumo-line border-t"
                                                >
                                                    <td className="py-1">
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            disabled={
                                                                suggestion.extra >
                                                                1e9
                                                            }
                                                            aria-pressed={
                                                                extra ===
                                                                suggestion.extra
                                                            }
                                                            aria-label={`Use ${suggestion.percent}% higher payment: ${money(suggestion.payment, currency)} per month`}
                                                            onClick={() =>
                                                                onChange(
                                                                    suggestion.extra,
                                                                )
                                                            }
                                                        >
                                                            +
                                                            {suggestion.percent}
                                                            %
                                                        </Button>
                                                    </td>
                                                    <td className="text-right tabular-nums">
                                                        {money(
                                                            suggestion.payment,
                                                            currency,
                                                        )}
                                                    </td>
                                                    <td className="px-2 text-right tabular-nums">
                                                        {payoffLabel(
                                                            suggestion.projection,
                                                        )}
                                                    </td>
                                                    <td className="text-right tabular-nums">
                                                        {comparison.minimum
                                                            ?.interest !=
                                                            null &&
                                                        suggestion.projection
                                                            ?.interest != null
                                                            ? money(
                                                                  Math.max(
                                                                      0,
                                                                      comparison
                                                                          .minimum
                                                                          .interest -
                                                                          suggestion
                                                                              .projection
                                                                              .interest,
                                                                  ),
                                                                  currency,
                                                                  true,
                                                              )
                                                            : "—"}
                                                    </td>
                                                </tr>
                                            ),
                                        )}
                                    </tbody>
                                </table>
                                <p className="text-kumo-subtle text-xs">
                                    *Against the minimum payment, at the current
                                    rate.
                                </p>
                            </section>
                        )}
                </>
            )}
            <details className="border-kumo-line border-t pt-3 text-kumo-subtle text-xs leading-relaxed">
                <summary className="cursor-pointer py-1 font-medium text-foreground">
                    Loan details & estimate assumptions
                </summary>
                <div className="space-y-2 pt-2">
                    <p>
                        Monthly estimate using today’s balance and rate, with no
                        future borrowing.{" "}
                        {loan.repaymentType === null
                            ? "Assumes principal-and-interest repayments. "
                            : ""}
                        Actual daily interest, fees, rate changes and repayment
                        timing will differ.{" "}
                        {loan.offsetEnabled
                            ? "This loan supports an offset; offset savings are not included. "
                            : ""}
                        Extra repayments may have limits or fees, especially on
                        fixed loans.
                    </p>
                    <p>
                        {loan.rateSource === "bank"
                            ? "Synced lender rate"
                            : "Rate from Liabilities"}
                        {loan.observedAt
                            ? ` · loan details updated ${dateLabel(loan.observedAt)}`
                            : ""}
                        {loan.balanceObservedAt
                            ? ` · balance updated ${dateLabel(loan.balanceObservedAt)}`
                            : ""}
                        .
                    </p>
                    <p>
                        Original loan: {money(loan.originalAmount, currency)}
                        {loan.loanEndDate
                            ? ` · loan end date: ${dateLabel(loan.loanEndDate)}`
                            : ""}
                        .
                    </p>
                    <p>
                        Changing the budget does not instruct your bank to
                        change repayments.
                    </p>
                </div>
            </details>
        </div>
    );
}
