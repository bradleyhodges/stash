"use client";

import { EChartsBarChart } from "@repo/design-system/components/evilcharts/charts/echarts-bar-chart";
import type { PlanEntry } from "@repo/shared/budget/types";
import { useTheme } from "next-themes";
import type { JSX } from "react";
import { useMemo } from "react";
import { billsCashflowMonths } from "@/lib/wealth/bills-chart";
import { money } from "@/lib/wealth/format";
import { Metrics, MetricsItem, MetricsItemTitle } from "../shared/metrics";

const COMPACT_AMOUNT_FORMATTER = new Intl.NumberFormat("en-AU", {
    notation: "compact",
    maximumFractionDigits: 1,
});

/** Shares the calendar's dated schedule totals, including its known-date limits. */
export const BillsCashflowChart = ({
    entries,
    asOf,
    currency,
}: {
    entries: PlanEntry[];
    asOf: string;
    currency: string;
}): JSX.Element => {
    const { resolvedTheme } = useTheme();
    const dark = resolvedTheme === "dark";
    const months = useMemo(
        () => billsCashflowMonths(entries, asOf, currency),
        [entries, asOf, currency],
    );
    const hasPayments = months.some((month) => month.payments > 0);
    const incomeColour = dark ? "#34d399" : "#047857";
    const outgoingColour = dark ? "#38bdf8" : "#0369a1";
    const options = useMemo(() => {
        const axisColour = dark ? "#a3a3a3" : "#737373";

        return {
            grid: { left: 48, right: 12, top: 28, bottom: 40 },
            xAxis: {
                type: "category",
                data: months.map((month) => month.month),
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: {
                    color: axisColour,
                    fontSize: 10,
                    hideOverlap: true,
                    formatter: (_: string, index: number) =>
                        months[index]?.label ?? "",
                },
            },
            yAxis: {
                type: "value",
                min: 0,
                splitNumber: 3,
                axisLine: { show: false },
                axisTick: { show: false },
                axisLabel: {
                    color: axisColour,
                    fontSize: 10,
                    formatter: (value: number) =>
                        COMPACT_AMOUNT_FORMATTER.format(value),
                },
                splitLine: {
                    lineStyle: { color: dark ? "#ffffff12" : "#0000000c" },
                },
            },
            tooltip: {
                trigger: "axis",
                confine: true,
                renderMode: "richText",
                backgroundColor: dark ? "#171717" : "#ffffff",
                borderColor: dark ? "#404040" : "#e5e5e5",
                textStyle: {
                    color: dark ? "#fafafa" : "#171717",
                    fontSize: 12,
                },
                formatter: (params: unknown) => {
                    const first = Array.isArray(params) ? params[0] : params;
                    if (
                        !first ||
                        typeof first !== "object" ||
                        !("dataIndex" in first)
                    )
                        return "";
                    const month = months[Number(first.dataIndex)];
                    if (!month) return "";
                    const period =
                        month.period === "past"
                            ? "Past schedule"
                            : month.period === "current"
                              ? "This month"
                              : "Upcoming schedule";

                    return `${month.label} · ${period}\nIncome: ${money(month.income, currency)}\nOutgoings: ${money(month.outgoings, currency)}\nDifference: ${money(month.income - month.outgoings, currency)}`;
                },
            },
            series: [
                { name: "Income", key: "income" as const, color: incomeColour },
                {
                    name: "Outgoings",
                    key: "outgoings" as const,
                    color: outgoingColour,
                },
            ].map(({ name, key, color }) => ({
                name,
                type: "bar",
                barMaxWidth: 18,
                barGap: "25%",
                itemStyle: { color, borderRadius: [2, 2, 0, 0] },
                data: months.map((month) => month[key]),
                animation: false,
            })),
        };
    }, [months, currency, dark, incomeColour, outgoingColour]);

    return (
        <Metrics
            className="grid-cols-1"
            aria-label="Scheduled income and outgoings"
        >
            <MetricsItem className="flex flex-col gap-3 lg:px-6 lg:py-4">
                <MetricsItemTitle label="Income and outgoings by month" />

                <dd className="min-w-0 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-kumo-subtle">
                        <p>
                            Last 3 months · This month · Next 12 months ·{" "}
                            {currency}
                        </p>

                        <ul className="flex gap-4" aria-label="Chart legend">
                            <li className="flex items-center gap-1.5">
                                <span
                                    className="size-2.5 rounded-xs"
                                    style={{ backgroundColor: incomeColour }}
                                    aria-hidden="true"
                                />
                                Income
                            </li>

                            <li className="flex items-center gap-1.5">
                                <span
                                    className="size-2.5 rounded-xs"
                                    style={{ backgroundColor: outgoingColour }}
                                    aria-hidden="true"
                                />
                                Outgoings
                            </li>
                        </ul>
                    </div>

                    {hasPayments ? (
                        <>
                            <div
                                className="relative h-56 w-full sm:h-64"
                                aria-hidden="true"
                            >
                                <EChartsBarChart
                                    data={[]}
                                    config={{}}
                                    chartOptions={options}
                                    animation={false}
                                    className="h-full w-full"
                                />

                                <div className="pointer-events-none absolute top-0 right-3 bottom-10 left-12">
                                    <div className="absolute top-7 bottom-0 left-0 w-[18.75%] bg-foreground/3" />

                                    <div className="border-kumo-subtle absolute inset-y-0 left-[21.875%] border-l border-dashed">
                                        <span className="relative -left-1 inline-block bg-background px-1 text-[10px] whitespace-nowrap text-kumo-subtle">
                                            This month
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <details className="text-sm">
                                <summary className="min-h-11 w-fit cursor-pointer rounded-sm py-3 text-kumo-subtle underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                                    View monthly amounts
                                </summary>

                                <div className="mt-2 overflow-x-auto">
                                    <table className="w-full text-left text-xs tabular-nums sm:text-sm">
                                        <caption className="sr-only">
                                            Scheduled monthly amounts in{" "}
                                            {currency}. Past amounts are not
                                            payment confirmations.
                                        </caption>

                                        <thead>
                                            <tr className="border-b border-kumo-line text-kumo-subtle">
                                                <th
                                                    scope="col"
                                                    className="py-2 pr-3 font-medium"
                                                >
                                                    Month
                                                </th>

                                                <th
                                                    scope="col"
                                                    className="px-2 py-2 text-right font-medium"
                                                >
                                                    Income
                                                </th>

                                                <th
                                                    scope="col"
                                                    className="py-2 pl-2 text-right font-medium"
                                                >
                                                    Outgoings
                                                </th>
                                            </tr>
                                        </thead>

                                        <tbody>
                                            {months.map((month) => (
                                                <tr
                                                    key={month.month}
                                                    className="border-b border-kumo-line last:border-0"
                                                >
                                                    <th
                                                        scope="row"
                                                        className="py-2 pr-3 font-normal"
                                                    >
                                                        {month.label}

                                                        <span
                                                            className={
                                                                month.period ===
                                                                "current"
                                                                    ? "block text-kumo-subtle"
                                                                    : "sr-only"
                                                            }
                                                        >
                                                            {month.period ===
                                                            "current"
                                                                ? "This month"
                                                                : month.period ===
                                                                    "past"
                                                                  ? "Past schedule"
                                                                  : "Upcoming schedule"}
                                                        </span>
                                                    </th>

                                                    <td className="px-2 py-2 text-right">
                                                        {money(
                                                            month.income,
                                                            currency,
                                                        )}
                                                    </td>

                                                    <td className="py-2 pl-2 text-right">
                                                        {money(
                                                            month.outgoings,
                                                            currency,
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </details>
                        </>
                    ) : (
                        <p className="py-8 text-sm text-kumo-subtle">
                            No dated payments in {currency} are included in this
                            period. Check payment dates and calendar visibility
                            in Budget or the linked income and loan records.
                        </p>
                    )}

                    <p className="text-xs text-kumo-subtle">
                        Scheduled amounts, not confirmed payments. Earlier
                        months include only dates covered by recorded schedules.
                    </p>
                </dd>
            </MetricsItem>
        </Metrics>
    );
};
