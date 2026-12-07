"use client";

import {
    type ChartConfig,
    EChartsBarChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import { EChartsLineChart } from "@repo/design-system/components/evilcharts/charts/echarts-line-chart";
import { useTheme } from "next-themes";
import { type JSX, useMemo } from "react";
import {
    balanceChartTooltip,
    compactAmount,
    loanBalanceSegments,
    progressChartOptions,
} from "@/lib/wealth/liability-chart-options";
import type { LoanPerformance } from "@/lib/wealth/liability-performance";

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
 * Plots observed and projected loan balances using the active chart theme.
 *
 * @param props - The loans and the report date used for projections.
 */
export const LoanPaydownPlot = ({
    loans,
    asOf,
}: {
    loans: LoanPerformance[];
    asOf: string;
}): JSX.Element => {
    const { resolvedTheme } = useTheme();
    const dark = resolvedTheme === "dark";

    // Rebuild the projection when its loans, report date or theme change
    const options = useMemo(
        () => progressChartOptions(loans, asOf, dark),
        [loans, asOf, dark],
    );

    return (
        <EChartsLineChart
            data={[]}
            config={{}}
            chartOptions={options}
            animation={false}
            className="h-full w-full"
        />
    );
};

/**
 * Compares paid-down and remaining principal for each displayed loan.
 *
 * @param props - The loans whose balances are compared.
 */
export const LoanBreakdownPlot = ({
    loans,
}: {
    loans: LoanPerformance[];
}): JSX.Element => {
    const { resolvedTheme } = useTheme();
    const chartData = useMemo(() => loans.map(loanBalanceSegments), [loans]);

    // Keep chart labels and tooltips readable in both themes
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
                tickFormatter={(value) => compactAmount(Number(value))}
            />

            <EChartsBarChart.Bar dataKey="paidDown" />

            <EChartsBarChart.Bar dataKey="currentBalance" />

            <EChartsBarChart.Bar dataKey="interestAndFees" variant="hatched" />
        </EChartsBarChart>
    );
};
