// The budget breakdown loads this ring through its existing next/dynamic boundary.
// react-doctor-disable-next-line prefer-dynamic-import
import {
    type ChartConfig,
    EChartsPieChart,
    type EChartsPieChartProps,
    type TooltipComponentFormatterCallbackParams,
    type TooltipFormatter,
} from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import type { ReactElement } from "react";
import { useMemo } from "react";
import type { BreakdownRow } from "../index";
import { BudgetBreakdownChartTooltip } from "./tooltip";

interface ChartData {
    [key: string]: {
        label: string;
        colors: { light: string[]; dark: string[] };
    };
}

type ChartDataType = Record<"name", string> & Record<"amount", number>;

/** Draws the budget allocation ring in the same order and colours as its accessible legend. */
const BudgetBreakdownRing = ({
    currency,
    rows,
    total,
}: {
    currency: string;
    total: number;
    rows: BreakdownRow[];
}): ReactElement => {
    const compactFormatter = useMemo(
        () =>
            new Intl.NumberFormat("en-AU", {
                style: "currency",
                currency: currency,
                notation: "compact",
                maximumFractionDigits: 1,
            }),
        [currency],
    );

    const chartConfig: ChartData = useMemo(
        () =>
            ({
                ...Object.fromEntries(
                    rows.map((row) => [
                        sanitizeName(row.name),
                        {
                            label: row.name,
                            colors: {
                                light: [row.color],
                                dark: [row.color],
                            },
                        },
                    ]),
                ),
            }) satisfies ChartConfig,
        [rows],
    );

    const rowsData: ChartDataType[] = useMemo(
        () =>
            rows.map((row) => ({
                name: sanitizeName(row.name),
                amount: row.amount,
            })),
        [rows],
    ) satisfies EChartsPieChartProps<ChartDataType>["data"];

    const labelMap = useMemo(() => {
        return Object.fromEntries(
            rows.map((row) => [sanitizeName(row.name), row.name]),
        );
    }, [rows]);

    return (
        <div className="relative size-44 shrink-0" aria-hidden="true">
            <EChartsPieChart
                className="size-full p-0!"
                data={rowsData}
                dataKey="amount"
                nameKey="name"
                config={chartConfig}
                chartOptions={{
                    tooltip: {
                        confine: false,
                        appendToBody: true,
                        backgroundColor: "transparent",
                        borderColor: "transparent",
                        borderWidth: 0,
                        padding: 0,
                        extraCssText:
                            "box-shadow: none; backdrop-filter: none;",
                        formatter: (
                            params: TooltipComponentFormatterCallbackParams,
                        ): TooltipFormatter =>
                            BudgetBreakdownChartTooltip({ params, labelMap }),
                    },
                }}
            >
                <EChartsPieChart.Tooltip variant="frosted-glass" />
                <EChartsPieChart.Pie
                    isClickable={false}
                    innerRadius={66}
                    paddingAngle={4}
                    cornerRadius={6}
                    outerRadius="100%"
                />
            </EChartsPieChart>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-kumo-subtle">
                    Allocated / month
                </span>

                <strong className="mt-1 text-xl tabular-nums">
                    {compactFormatter.format(total)}
                </strong>
            </div>
        </div>
    );
};

const sanitizeName = (name: string): string =>
    name.replace(/[^a-zA-Z0-9]/g, "_");

export default BudgetBreakdownRing;
