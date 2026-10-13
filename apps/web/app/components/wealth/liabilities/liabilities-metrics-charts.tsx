"use client";

import {
    type ChartConfig as BarChartConfig,
    EChartsBarChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import {
    EChartsLineChart,
    type ChartConfig as LineChartConfig,
} from "@repo/design-system/components/evilcharts/charts/echarts-line-chart";
import { cn } from "@repo/design-system/lib/utils";
import dayjs from "dayjs";
import { useMemo } from "react";
import type { WealthState } from "@/lib/wealth/types";
import { MetricsItem, MetricsItemTitle } from "../shared/metrics";

const paydownChartConfig = {
    current: {
        label: "This week",
        colors: { light: ["#171717"], dark: ["#fafafa"] },
    },
    previous: {
        label: "Last week",
        colors: { light: ["#d4d4d4"], dark: ["#525252"] },
    },
} satisfies LineChartConfig;

export const AllLoansPaydownEstimationChart = ({
    data,
}: {
    data: Pick<WealthState, "summary" | "liabilities" | "pagination">;
}) => {
    // const chartData = useMemo(() => {
    //     return data.liabilities.map((loan) => {
    //         const numberOfPeriods = dayjs(loan.nextPaymentDate).diff(dayjs(loan.), "month");
    //         const averageInterestPerPeriod

    //         return {
    //         slot: loan.name,
    //         current: loan.startBalance - loan.currentBalance,
    //         previous: loan.startBalance,
    //     }});
    // }, [data]);

    const chartData = [
        { slot: "2021", current: 14, previous: 34 },
        { slot: "2022", current: 9, previous: 41 },
        { slot: "2023", current: 18, previous: 37 },
        { slot: "2024", current: 26, previous: 29 },
        { slot: "2025", current: 31, previous: 24 },
        { slot: "2026", current: 27, previous: 33 },
        { slot: "2027", current: 19, previous: 45 },
        { slot: "2028", current: 12, previous: 52 },
        { slot: "2029", current: 16, previous: 47 },
        { slot: "2030", current: 22, previous: 39 },
        { slot: "2031", current: 15, previous: 44 },
        { slot: "2032", current: 11, previous: 50 },
        { slot: "2033", current: 17, previous: 43 },
        { slot: "2034", current: 24, previous: 31 },
        { slot: "2035", current: 20, previous: 26 },
        { slot: "2036", current: 13, previous: 22 },
        { slot: "2037", current: 21, previous: 28 },
        { slot: "2038", current: 29, previous: 36 },
        { slot: "2039", current: 34, previous: 42 },
        { slot: "2040", current: 28, previous: 55 },
    ];

    return (
        <MetricsItem className="col-span-1! gap-3 lg:px-6 lg:py-4">
            <MetricsItemTitle label="Loan payment progress" />

            <div className="-mt-5 h-27.5 min-h-0 w-full flex-1">
                <EChartsLineChart
                    data={chartData}
                    config={paydownChartConfig}
                    xDataKey="slot"
                    className="h-full w-full"
                    curveType="linear"
                >
                    {/* <EChartsLineChart.Grid /> */}
                    <EChartsLineChart.XAxis
                        dataKey="slot"
                        tickFormatter={(value, index) => {
                            // Only show the first one, the last one, and every 3rd one in between
                            if (
                                index === 0 ||
                                index === chartData.length - 1 ||
                                index % 3 === 0
                            ) {
                                return value;
                            }
                            return "";
                        }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <EChartsLineChart.Tooltip />
                    <EChartsLineChart.Line
                        dataKey="previous"
                        strokeVariant="dashed"
                        strokeWidth={1.5}
                        enableBufferLine
                    />
                    <EChartsLineChart.Line
                        dataKey="current"
                        strokeVariant="solid"
                        strokeWidth={1.5}
                    >
                        <EChartsLineChart.ActiveDot />
                    </EChartsLineChart.Line>
                </EChartsLineChart>
            </div>
        </MetricsItem>
    );
};

const breakdownChartConfig = {
    originalBalance: {
        label: "Original Balance",
        colors: {
            light: ["#047857"],
            dark: ["#10b981"],
        },
    },
    currentBalance: {
        label: "Current Balance",
        colors: {
            light: ["#be123c"],
            dark: ["#f43f5e"],
        },
    },
} satisfies BarChartConfig;

export const AllLoansBreakdownHistoryChart = ({
    data,
}: {
    data: Pick<WealthState, "summary" | "liabilities" | "pagination">;
}) => {
    // const chartData = useMemo(() => {
    //     return data.liabilities.map((loan) => {
    //         const numberOfPeriods = dayjs(loan.nextPaymentDate).diff(dayjs(loan.), "month");
    //         const averageInterestPerPeriod

    //         return {
    //         slot: loan.name,
    //         current: loan.startBalance - loan.currentBalance,
    //         previous: loan.startBalance,
    //     }});
    // }, [data]);

    const chartData = [
        {
            loan: "Fully Paid Loan A",
            originalBalance: 10000,
            currentBalance: 0,
        },
        { loan: "Loan B", originalBalance: 28500, currentBalance: 21521 },
        { loan: "Loan C", originalBalance: 201661, currentBalance: 183591 },
        { loan: "Loan D", originalBalance: 85454, currentBalance: 78508 },
    ];

    return (
        <MetricsItem className="col-span-1! gap-3 lg:px-6 lg:py-4">
            <MetricsItemTitle label="Loan payment progress" />

            <div className="-mt-5 h-27.5 min-h-0 w-full flex-1">
                <EChartsBarChart
                    data={chartData}
                    config={breakdownChartConfig}
                    className="h-full w-full"
                    stackType="stacked"
                >
                    {/* <EChartsBarChart.Grid /> */}
                    <EChartsBarChart.Tooltip />
                    <EChartsBarChart.Bar
                        dataKey="originalBalance"
                        variant="default"
                        isClickable
                    />
                    <EChartsBarChart.Bar
                        dataKey="currentBalance"
                        variant="default"
                        isClickable
                    />
                </EChartsBarChart>
            </div>
        </MetricsItem>
    );
};
