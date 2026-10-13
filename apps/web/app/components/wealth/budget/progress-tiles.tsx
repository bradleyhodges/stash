"use client";

import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import {
    type ChartConfig,
    EChartsPieChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import {
    IconArrowRight,
    IconCurrencyDollar,
    IconListDetails,
    IconPercentage30,
} from "@tabler/icons-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { rotateHexForDarkMode } from "@/lib/convert-hex-dark";
import { budgetSummary } from "@/lib/wealth/budget-summary";
import { money, percent } from "@/lib/wealth/format";
import { ProgressTrack } from "../shared/visuals";

export function BudgetProgressTiles({
    plan,
    reduced,
}: {
    plan: AllocationPlan;
    reduced: boolean;
}) {
    const summary = budgetSummary(plan);
    const incomplete = summary.unallocated === null;
    const overallocated = (summary.unallocated ?? 0) < 0;
    const showCents = plan.editor?.showCents ?? true;
    const amount = (value: number | null) =>
        money(value, plan.currency, !showCents);
    const data = summary.rows.map((row, index) => ({
        ...row,
        key: `allocation-${index}`,
    }));
    const config = Object.fromEntries(
        data.map((row) => [
            row.key,
            {
                label: row.name,
                colors: {
                    light: [row.color],
                    dark: [rotateHexForDarkMode(row.color)],
                },
            },
        ]),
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
                        <p className="font-medium text-kumo-subtle text-xs">
                            Monthly income
                        </p>
                        <p className="font-bold text-xl tabular-nums">
                            {amount(plan.monthlyIncome)}
                        </p>
                        <Link
                            href="/income"
                            className="inline-flex items-center gap-1 text-primary text-xs"
                        >
                            Configure income{" "}
                            <IconArrowRight
                                aria-hidden="true"
                                className="size-3.5"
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
                        <p className="font-medium text-kumo-subtle text-xs">
                            Total budgeted
                        </p>
                        <p className="font-bold text-xl tabular-nums">
                            {amount(summary.allocated)}
                        </p>
                        <p className="text-kumo-subtle text-xs">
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
                    <p className="font-medium text-kumo-subtle text-xs">
                        {overallocated ? "Over allocated" : "Left to allocate"}
                    </p>
                    <p
                        className={`font-bold text-xl tabular-nums ${overallocated || incomplete ? "text-amber-700 dark:text-amber-300" : ""}`}
                    >
                        {incomplete
                            ? "Needs review"
                            : amount(Math.abs(summary.unallocated ?? 0))}
                    </p>
                    <p className="max-w-48 text-kumo-subtle text-xs leading-5">
                        {incomplete
                            ? "Complete missing amounts and review savings allocations."
                            : "After planned spending and savings allocations."}
                    </p>
                </div>
            </div>
            <div className="min-w-0 bg-background p-5 md:col-span-2 xl:col-span-1">
                <h2 className="font-semibold text-kumo-subtle text-sm">
                    Budget allocation
                </h2>
                {data.length ? (
                    <div className="mt-3 flex min-w-0 flex-col items-center gap-3 sm:flex-row">
                        <EChartsPieChart
                            className="size-40 shrink-0"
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
                            {data.map((row) => (
                                <li
                                    key={row.id}
                                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-1 text-xs"
                                >
                                    <span className="flex min-w-0 items-center gap-2">
                                        <span
                                            aria-hidden="true"
                                            className="size-2.5 shrink-0 rounded-sm bg-[var(--category-color)] dark:bg-[var(--category-color-dark)]"
                                            style={
                                                {
                                                    "--category-color":
                                                        row.color,
                                                    "--category-color-dark":
                                                        rotateHexForDarkMode(
                                                            row.color,
                                                        ),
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
                            ))}
                        </ul>
                    </div>
                ) : (
                    <p className="mt-3 text-kumo-subtle text-sm">
                        Add income and budget items to see your allocation.
                    </p>
                )}
            </div>
        </section>
    );
}
