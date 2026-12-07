"use client";

import {
    type ChartConfig,
    EChartsBarChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import { EChartsLineChart } from "@repo/design-system/components/evilcharts/charts/echarts-line-chart";
import { useTheme } from "next-themes";
import type { JSX } from "react";
import { useMemo } from "react";
import {
    balanceChartTooltip,
    compactAmount,
    loanBalanceSegments,
    progressChartOptions,
} from "@/lib/wealth/liability-chart-options";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";
import { MetricsItem, MetricsItemTitle } from "../shared/metrics";

const BREAKDOWN_CONFIG = {
    paidDown: {
        label: "Paid down",
        colors: { light: ["oklch(72.3% 0.219 149.579)"], dark: ["#34d399"] },
    },
    currentBalance: {
        label: "Remaining",
        colors: {
            light: ["oklch(71.5% 0.143 215.221)"],
            dark: ["oklch(78.9% 0.154 211.53)"],
        },
    },
    interestAndFees: {
        label: "Est. interest and fees",
        colors: {
            light: ["oklch(86.5% 0.127 207.078)"],
            dark: ["oklch(91.7% 0.08 205.041)"],
        },
    },
} satisfies ChartConfig;

/**
 * Builds theme-aware loan progress projections and includes the observed balances when
 * available.
 *
 * @param props - The loans and the report date used for projections.
 */
export const AllLoansPaydownEstimationChart = ({
    loans,
    asOf,
}: {
    loans: LoanPerformance[];
    asOf: string;
}): JSX.Element => {
    const { resolvedTheme } = useTheme();
    const dark = resolvedTheme === "dark";
    const options = useMemo(
        () => progressChartOptions(loans, asOf, dark),
        [loans, asOf, dark],
    );
    const hasHistory = loans.some((loan) => loan.history.length > 0);

    return (
        <MetricsItem className="col-span-1! flex flex-col gap-3 pb-2 lg:px-4 lg:py-4">
            <MetricsItemTitle
                label="Loan repayment progress"
                help="Outstanding balances from establishment to expected payoff. Missing history is estimated between known balances using the observed average rate. Dashed lines begin with the current calendar year and continue through projected payoff."
                className="lg:px-2"
            />

            <dd className="min-w-0 flex-1 lg:-mt-4 lg:mb-0">
                {hasHistory ? (
                    <div className="h-40 w-full" aria-hidden="true">
                        <EChartsLineChart
                            data={[]}
                            config={{}}
                            chartOptions={options}
                            animation={false}
                            className="h-full w-full"
                        />
                    </div>
                ) : (
                    <p className="py-8 text-sm text-kumo-subtle">
                        Add a loan balance to see repayment progress.
                    </p>
                )}

                {loans.some(
                    (loan) =>
                        loan.status === "not-repaying" ||
                        loan.status === "beyond-horizon",
                ) && (
                    <p className="mt-2 text-xs text-kumo-subtle">
                        Loans without a payoff date show the next 12 months.
                        Review their repayment assumptions below.
                    </p>
                )}
            </dd>
        </MetricsItem>
    );
};

/**
 * Compares paid-down and remaining principal for the loans using the active chart theme.
 *
 * @param props - The loans whose balances are compared.
 */
export const AllLoansBreakdownHistoryChart = ({
    loans,
}: {
    loans: LoanPerformance[];
}): JSX.Element => {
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
        <MetricsItem className="col-span-1! flex flex-col gap-3 pb-2 lg:px-4 lg:py-4">
            <MetricsItemTitle
                label="Loan balances and lifetime cost"
                help="Each loan is one stack: principal paid down at the bottom, remaining balance above it, and estimated lifetime interest and recorded fees on top. Paid down and remaining together equal the original borrowing unless the balance has increased. The full height is estimated lifetime payments; missing estimates omit the striped segment."
            />

            <dd className="min-w-0 flex-1 lg:-mt-4 lg:mb-0">
                <div className="h-40 w-full" aria-hidden="true">
                    <EChartsBarChart
                        data={chartData}
                        config={BREAKDOWN_CONFIG}
                        xDataKey="loan"
                        className="h-full w-full"
                        stackType="stacked"
                        stackSegmentGap={2}
                        animation={true}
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

                {/* {loans.some(
                    (loan) => loan.estimatedLifetimePayments === null,
                ) && (
                    <p className="mt-2 text-kumo-subtle text-xs">
                        Some lifetime estimates need more loan details. See
                        assumptions below.
                    </p>
                )} */}
            </dd>
        </MetricsItem>
    );
};
