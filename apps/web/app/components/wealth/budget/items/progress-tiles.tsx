"use client";

import {
    type ChartConfig,
    EChartsPieChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import {
    IconArrowRight,
    IconCurrencyDollar,
    IconListDetails,
    IconPercentage30,
} from "@tabler/icons-react";
import Link from "next/link";
import type { CSSProperties, JSX } from "react";
import { rotateHexForDarkMode } from "@/lib/convertHexDark";
import { budgetSummary } from "@/lib/wealth/budget-summary";
import { money, percent } from "@/lib/wealth/format";
import { ProgressTrack } from "../../shared/visuals";

const UNALLOCATED_COLOUR = "oklch(87.2% 0.01 258.338)";

/**
 * Shows plan allocation and groups the small slices so the chart remains readable.
 *
 * @param props - The allocation plan and reduced-motion state.
 */
export const BudgetProgressTiles = ({
    plan,
    reduced,
}: {
    plan: AllocationPlan;
    reduced: boolean;
}): JSX.Element => {
    const summary = budgetSummary(plan);
    const incomplete = summary.unallocated === null;
    const overallocated = (summary.unallocated ?? 0) < 0;
    const showCents = plan.editor?.showCents ?? true;
    const amount = (value: number | null) =>
        money(value, plan.currency, !showCents);

    // Categories under 1% are rolled into one slice. Unallocated stays on its own.
    // Keep unallocated funds visible even when their share is below the grouping threshold
    const headline = summary.rows.filter(
        (row) => row.share >= 1 || row.id === "unallocated",
    );
    const others = summary.rows.filter(
        (row) => row.share < 1 && row.id !== "unallocated",
    );
    const data = [
        ...headline.map((row, index) => ({
            ...row,
            key: `allocation-${index}`,
        })),
        ...(others.length > 0
            ? [
                  {
                      ...others[0],
                      id: "category:All Others",
                      key: "allocation-all-others",
                      name: "All others",
                      value: others.reduce(
                          (total, row) => total + row.value,
                          0,
                      ),
                      share: others.reduce(
                          (total, row) => total + row.share,
                          0,
                      ),
                  },
              ]
            : []),
    ];

    const config = Object.fromEntries(
        data.map((row) => {
            const colors = sliceColors(row);

            return [
                row.key,
                {
                    label: row.name,
                    colors: {
                        light: [colors.light],
                        dark: [colors.dark],
                    },
                },
            ];
        }),
    ) satisfies ChartConfig;

    return (
        <section
            aria-label="Monthly budget summary"
            className="mt-7 mb-12 grid min-w-0 gap-px overflow-hidden rounded-xl border border-kumo-line bg-kumo-line md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]"
        >
            <div className="divide-y divide-kumo-line bg-background">
                <div className="flex gap-3.5 px-5 py-4">
                    <IconCurrencyDollar
                        aria-hidden="true"
                        className="mt-1 size-6 shrink-0 text-emerald-700 dark:text-emerald-400"
                    />

                    <div className="min-w-0 space-y-1">
                        <p className="text-xs font-medium text-kumo-subtle">
                            Monthly income
                        </p>

                        <p className="text-xl font-bold tabular-nums">
                            {amount(plan.monthlyIncome)}
                        </p>

                        <Link
                            href="/income"
                            className="inline-flex items-center gap-0 text-xs text-primary hover:[&>svg]:translate-x-1 hover:[&>svg]:scale-100 hover:[&>svg]:opacity-100"
                        >
                            Configure income{" "}
                            <IconArrowRight
                                aria-hidden="true"
                                className="size-3.5 scale-90 opacity-0 transition-[transform,translate,scale,opacity]"
                            />
                        </Link>
                    </div>
                </div>

                <div className="flex gap-3.5 px-5 py-4">
                    <IconListDetails
                        aria-hidden="true"
                        className="mt-1 size-6 shrink-0 text-blue-700 dark:text-blue-400"
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-medium text-kumo-subtle">
                            Total budgeted
                        </p>

                        <p className="text-xl font-bold tabular-nums">
                            {amount(summary.allocated)}
                        </p>

                        <p className="text-xs text-kumo-subtle">
                            {summary.incomeShare === null
                                ? "No planned income"
                                : `${percent(summary.incomeShare, 0)} of income`}
                        </p>

                        <ProgressTrack
                            value={
                                summary.incomeShare ??
                                (summary.allocated > 0 ? 100 : 0)
                            }
                            label="Planned income allocated"
                            tone={overallocated ? "red" : "blue"}
                            className="mt-2 h-2 w-full"
                            trackColor="#e8ebf1"
                        />
                    </div>
                </div>
            </div>

            <div className="flex gap-3.5 bg-background px-5 py-4">
                <IconPercentage30
                    aria-hidden="true"
                    className="mt-1 size-6 shrink-0 text-indigo-700 dark:text-indigo-400"
                />

                <div className="min-w-0 space-y-1">
                    <p className="text-xs font-medium text-kumo-subtle">
                        {overallocated ? "Over allocated" : "Left to allocate"}
                    </p>

                    <p
                        className={`text-xl font-bold tabular-nums ${overallocated || incomplete ? "text-amber-700 dark:text-amber-300" : ""}`}
                    >
                        {incomplete
                            ? "Needs review"
                            : amount(Math.abs(summary.unallocated ?? 0))}
                    </p>

                    <p className="max-w-48 text-xs leading-5 text-kumo-subtle">
                        {incomplete
                            ? "Complete missing amounts and review savings allocations."
                            : "After planned spending and savings allocations."}
                    </p>
                </div>
            </div>

            <div className="min-w-0 bg-background p-5 md:col-span-2 xl:col-span-1">
                <h2 className="text-sm font-semibold text-kumo-subtle">
                    Budget allocation
                </h2>

                {data.length ? (
                    <div className="mt-3 flex min-w-0 flex-col items-center gap-3 sm:flex-row">
                        <EChartsPieChart
                            className="echarts size-40 shrink-0 [&_[data-slot='tooltip']_.tabular-nums]:before:content-['$'] [&_[data-slot='tooltip']>div]:min-w-48"
                            data={data}
                            dataKey="value"
                            nameKey="key"
                            config={config}
                            animation={!reduced}
                        >
                            <EChartsPieChart.Tooltip />

                            <EChartsPieChart.Pie
                                innerRadius={30}
                                paddingAngle={3}
                                cornerRadius={5}
                            />
                        </EChartsPieChart>

                        <ul
                            aria-label="Budget allocation categories"
                            className="max-h-52 w-full min-w-0 flex-1 overflow-y-auto"
                        >
                            {data
                                // Largest categories at the top
                                .sort((a, b) => b.value - a.value)
                                // Remove unallocated category
                                .filter((row) => row.id !== "unallocated")
                                // Don't show categories with less than 1% of the budget
                                .filter((row) => row.share > 0.01)
                                // Limit number of categories to max 6
                                .slice(0, 6)
                                .map((row) => {
                                    const colors = sliceColors(row);

                                    return (
                                        <li
                                            key={row.id}
                                            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-1 text-xs"
                                        >
                                            <span className="flex min-w-0 items-center gap-2">
                                                <span
                                                    aria-hidden="true"
                                                    className="size-2.5 shrink-0 rounded-sm bg-(--category-color) dark:bg-(--category-color-dark)"
                                                    style={
                                                        {
                                                            "--category-color":
                                                                colors.light,
                                                            "--category-color-dark":
                                                                colors.dark,
                                                        } as CSSProperties
                                                    }
                                                />

                                                <span
                                                    className="truncate text-kumo-subtle"
                                                    title={row.name}
                                                >
                                                    {row.name}
                                                </span>
                                            </span>

                                            <span className="text-kumo-subtle tabular-nums">
                                                {percent(row.share, 1)}
                                            </span>

                                            <span className="font-semibold tabular-nums">
                                                {amount(row.value)}
                                            </span>
                                        </li>
                                    );
                                })}
                        </ul>
                    </div>
                ) : (
                    <p className="mt-3 text-sm text-kumo-subtle">
                        Add income and budget items to see your allocation.
                    </p>
                )}
            </div>
        </section>
    );
};

const sliceColors = (row: { id: string; color: string }) => {
    if (row.id === "unallocated")
        return { light: UNALLOCATED_COLOUR, dark: UNALLOCATED_COLOUR };

    return { light: row.color, dark: rotateHexForDarkMode(row.color) };
};
