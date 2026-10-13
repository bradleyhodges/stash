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
            </dd>
        </MetricsItem>
    );
}

const breakdownConfig = {
    originalBalance: {
        label: "Original",
        colors: { light: ["#a3a3a3"], dark: ["#a3a3a3"] },
    },
    currentBalance: {
        label: "Remaining",
        colors: { light: ["#047857"], dark: ["#34d399"] },
    },
    lifetimePayments: {
        label: "Est. lifetime payments",
        colors: { light: ["#737373"], dark: ["#d4d4d4"] },
    },
} satisfies ChartConfig;

export function AllLoansBreakdownHistoryChart({
    loans,
}: {
    loans: LoanPerformance[];
}) {
    const { resolvedTheme } = useTheme();
    const chartData = useMemo(
        () =>
            loans.map((loan) => ({
                loan: loan.name,
                originalBalance: loan.originalBalance,
                currentBalance: loan.currentBalance,
                lifetimePayments: loan.estimatedLifetimePayments,
            })),
        [loans],
    );
    const chartOptions = useMemo(
        () => ({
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
                help="Compare the original amount borrowed, today's outstanding principal and estimated total lifetime repayments, including interest. Hatching marks an estimate. Missing payoff or history inputs leave the lifetime bar unavailable."
            />
            <dd className="min-w-0 flex-1">
                <div className="h-44 w-full" aria-hidden="true">
                    <EChartsBarChart
                        data={chartData}
                        config={breakdownConfig}
                        xDataKey="loan"
                        className="h-full w-full"
                        stackType="default"
                        animation={false}
                        chartOptions={chartOptions}
                    >
                        <EChartsBarChart.XAxis
                            dataKey="loan"
                            hideDots
                            tickFormatter={(name) =>
                                name.length > 15
                                    ? `${name.slice(0, 14)}…`
                                    : name
                            }
                        />
                        <EChartsBarChart.YAxis
                            hideDots
                            tickFormatter={(value) =>
                                compactAmount(Number(value))
                            }
                        />
                        <EChartsBarChart.Bar dataKey="originalBalance" />
                        <EChartsBarChart.Bar dataKey="currentBalance" />
                        <EChartsBarChart.Bar
                            dataKey="lifetimePayments"
                            variant="hatched"
                        />
                    </EChartsBarChart>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-kumo-subtle text-xs">
                    <span>
                        <span
                            className="me-1 inline-block size-2 bg-neutral-400"
                            aria-hidden="true"
                        />
                        Original
                    </span>
                    <span>
                        <span
                            className="me-1 inline-block size-2 bg-emerald-700 dark:bg-emerald-400"
                            aria-hidden="true"
                        />
                        Remaining
                    </span>
                    <span>▨ Estimated lifetime</span>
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
