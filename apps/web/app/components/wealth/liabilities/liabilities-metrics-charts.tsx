"use client";

import {
    type ChartConfig,
    EChartsBarChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import { EChartsLineChart } from "@repo/design-system/components/evilcharts/charts/echarts-line-chart";
import { useTheme } from "next-themes";
import { useMemo } from "react";
import {
    balanceChartTooltip,
    compactAmount,
    loanBalanceSegments,
    loanChartColour,
    progressChartOptions,
} from "@/lib/wealth/liability-chart-options";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";
import { MetricsItem, MetricsItemTitle } from "../shared/metrics";

export function AllLoansPaydownEstimationChart({
    loans,
    asOf,
}: {
    loans: LoanPerformance[];
    asOf: string;
}) {
    const { resolvedTheme } = useTheme();
    const dark = resolvedTheme === "dark";
    const options = useMemo(
        () => progressChartOptions(loans, asOf, dark),
        [loans, asOf, dark],
    );
    const hasHistory = loans.some((loan) => loan.history.length > 0);
    return (
        <MetricsItem className="col-span-1! flex flex-col gap-3 lg:px-6 lg:py-4">
            <MetricsItemTitle
                label="Loan repayment progress"
                help="Outstanding balances from establishment to expected payoff. Missing history is estimated between known balances using the observed average rate. Dashed lines begin with the current calendar year and continue through projected payoff."
            />
            <dd className="min-w-0 flex-1">
                {hasHistory ? (
                    <div className="h-44 w-full" aria-hidden="true">
                        <EChartsLineChart
                            data={[]}
                            config={{}}
                            chartOptions={options}
                            animation={false}
                            className="h-full w-full"
                        />
                    </div>
                ) : (
                    <p className="py-8 text-kumo-subtle text-sm">
                        Add a loan balance to see repayment progress.
                    </p>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-kumo-subtle text-xs">
                    <span>Solid: past years</span>
                    <span>Dashed: {asOf.slice(0, 4)} onward</span>
                </div>
                <ul
                    aria-label="Loans shown"
                    className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs"
                >
                    {loans.map((loan) => (
                        <li
                            key={loan.id}
                            className="flex min-w-0 items-center gap-1.5"
                        >
                            <span
                                aria-hidden="true"
                                className="h-0.5 w-3 shrink-0"
                                style={{
                                    backgroundColor: loanChartColour(
                                        loan.id,
                                        dark,
                                    ),
                                }}
                            />
                            <span className="truncate">{loan.name}</span>
                        </li>
                    ))}
                </ul>
                {loans.some(
                    (loan) =>
                        loan.status === "not-repaying" ||
                        loan.status === "beyond-horizon",
                ) && (
                    <p className="mt-2 text-kumo-subtle text-xs">
                        Loans without a payoff date show the next 12 months.
                        Review their repayment assumptions below.
                    </p>
                )}
            </dd>
        </MetricsItem>
    );
}

const breakdownConfig = {
    paidDown: {
        label: "Paid down",
        colors: { light: ["#047857"], dark: ["#34d399"] },
    },
    currentBalance: {
        label: "Remaining",
        colors: { light: ["#be123c"], dark: ["#fb7185"] },
    },
    interestAndFees: {
        label: "Est. interest and fees",
        colors: { light: ["#be123c"], dark: ["#fb7185"] },
    },
} satisfies ChartConfig;

export function AllLoansBreakdownHistoryChart({
    loans,
}: {
    loans: LoanPerformance[];
}) {
    const { resolvedTheme } = useTheme();
    const chartData = useMemo(() => loans.map(loanBalanceSegments), [loans]);
    const chartOptions = useMemo(
        () => ({
            xAxis: {
                type: "category",
                data: loans.map((loan) => loan.name),
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: {
                    interval: 0,
                    hideOverlap: false,
                    fontSize: 10,
                    color: resolvedTheme === "dark" ? "#a3a3a3" : "#737373",
                    formatter: (name: string) =>
                        name.includes(" (")
                            ? name.replace(" (", "\n(")
                            : name.length > 20
                              ? `${name.slice(0, 19)}…`
                              : name,
                },
            },
            tooltip: {
                trigger: "axis",
                confine: true,
                formatter: balanceChartTooltip(loans),
                backgroundColor:
                    resolvedTheme === "dark" ? "#171717" : "#ffffff",
                borderColor: resolvedTheme === "dark" ? "#404040" : "#e5e5e5",
                textStyle: {
                    color: resolvedTheme === "dark" ? "#fafafa" : "#171717",
                    fontSize: 12,
                },
            },
        }),
        [loans, resolvedTheme],
    );
    return (
        <MetricsItem className="col-span-1! flex flex-col gap-3 lg:px-6 lg:py-4">
            <MetricsItemTitle
                label="Loan balances and lifetime cost"
                help="Each loan is one stack: principal paid down at the bottom, remaining balance above it, and estimated lifetime interest and recorded fees on top. Paid down and remaining together equal the original borrowing unless the balance has increased. The full height is estimated lifetime payments; missing estimates omit the striped segment."
            />
            <dd className="min-w-0 flex-1">
                <div className="h-44 w-full" aria-hidden="true">
                    <EChartsBarChart
                        data={chartData}
                        config={breakdownConfig}
                        xDataKey="loan"
                        className="h-full w-full"
                        stackType="stacked"
                        stackSegmentGap={0}
                        animation={false}
                        chartOptions={chartOptions}
                    >
                        <EChartsBarChart.XAxis dataKey="loan" hideDots />
                        <EChartsBarChart.YAxis
                            hideDots
                            tickFormatter={(value) =>
                                compactAmount(Number(value))
                            }
                        />
                        <EChartsBarChart.Bar dataKey="paidDown" />
                        <EChartsBarChart.Bar dataKey="currentBalance" />
                        <EChartsBarChart.Bar
                            dataKey="interestAndFees"
                            variant="hatched"
                        />
                    </EChartsBarChart>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-kumo-subtle text-xs">
                    <span>
                        <span
                            className="me-1 inline-block size-2 bg-emerald-700 dark:bg-emerald-400"
                            aria-hidden="true"
                        />
                        Paid down
                    </span>
                    <span>
                        <span
                            className="me-1 inline-block size-2 bg-rose-700 dark:bg-rose-400"
                            aria-hidden="true"
                        />
                        Remaining
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span
                            className="inline-block size-2 text-rose-700 dark:text-rose-400"
                            style={{
                                backgroundImage:
                                    "repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 3px)",
                            }}
                            aria-hidden="true"
                        />
                        Est. interest &amp; fees
                    </span>
                </div>
                {loans.some(
                    (loan) => loan.estimatedLifetimePayments === null,
                ) && (
                    <p className="mt-2 text-kumo-subtle text-xs">
                        Some lifetime estimates need more loan details. See
                        assumptions below.
                    </p>
                )}
            </dd>
        </MetricsItem>
    );
}
