"use client";

import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import type { BudgetColumn } from "@repo/database/budget/editor-types";
import {
    type ChartConfig,
    EChartsPieChart,
} from "@repo/design-system/components/evilcharts/charts/echarts-pie-chart";
import { Separator } from "@repo/design-system/components/separator";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArrowRight,
    IconCurrencyDollar,
    IconListDetails,
    IconPercentage30,
} from "@tabler/icons-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { rotateHexForDarkMode } from "@/lib/convert-hex-dark";
import type { BudgetDraft } from "@/lib/wealth/budget-editor";
import type {
    BudgetItemFilters,
    BudgetSort,
    budgetGroups,
} from "@/lib/wealth/budget-view";
import { money, percent } from "@/lib/wealth/format";
import { ProgressTrack } from "../shared/visuals";
import type { useBudgetEditor } from "./plan-provider";

export function BudgetProgressTiles({
    editor,
    plan,
    filters,
    setFilters,
    sort,
    setSort,
    snapshot,
    reduced,
    categories = [],
}: {
    editor: ReturnType<typeof useBudgetEditor>;
    plan: AllocationPlan;
    filters: BudgetItemFilters;
    setFilters: (filters: BudgetItemFilters) => void;
    sort: BudgetSort;
    setSort: (sort: BudgetSort) => void;
    snapshot: React.RefObject<BudgetDraft | null>;
    reduced: boolean;
    categories: ReturnType<typeof budgetGroups>;
}) {
    return (
        <section className="mt-7 mb-12 w-full min-w-0 rounded-xl bg-kumo-line/40 p-1">
            <motion.div
                layout={!reduced}
                className="relative flex w-full flex-row flex-nowrap items-stretch gap-1"
            >
                <AnimatePresence mode="popLayout">
                    {[
                        <div
                            className="flex flex-col gap-1 divide-y divide-kumo-line"
                            key="stacked"
                        >
                            <MonthlyIncome
                                income={plan.monthlyIncome}
                                currency={plan.currency}
                            />
                            <TotalBudgeted
                                income={plan.monthlyIncome}
                                available={plan.monthlyAvailable}
                                currency={plan.currency}
                            />
                        </div>,
                        <LeftToAllocate
                            available={plan.monthlyAvailable}
                            currency={plan.currency}
                            key="left-to-allocate"
                        />,
                        <AllocationChart
                            plan={plan}
                            currency={plan.currency}
                            categories={categories}
                            available={plan.monthlyAvailable}
                            key="allocation-chart"
                        />,
                    ].map((item, index) => (
                        <motion.div
                            key={item.key}
                            layout
                            initial={{ opacity: 0, y: -4 }}
                            animate={{
                                opacity: 1,
                                y: 0,
                                transition: { delay: index * 0.1 },
                            }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{
                                duration: reduced ? 0 : 0.18,
                            }}
                            className="w-1/4 bg-white px-6 py-4 first:rounded-l-lg first:p-0! last:w-2/4 last:rounded-r-lg last:p-0 first:[&>div>div]:px-6 first:[&>div>div]:py-4 not:last:[&>div]:h-[100px]"
                        >
                            {item}
                        </motion.div>
                    ))}
                </AnimatePresence>
            </motion.div>
        </section>
    );
}

const MonthlyIncome = ({
    income,
    currency,
}: {
    income: AllocationPlan["monthlyIncome"];
    currency: string;
}) => {
    return (
        <motion.div layout className="flex w-full flex-row gap-3.5">
            <div className="flex size-11 shrink-0 grow-0 items-center justify-center rounded-lg bg-green-500/10 text-green-700 dark:bg-green-700/30 dark:text-green-300">
                <IconCurrencyDollar stroke={2} className="size-6" />
            </div>

            <div className="flex flex-col gap-1">
                <p className="font-medium text-kumo-subtle text-xs">
                    <span className="hidden lg:inline">Total</span> monthly
                    income
                </p>
                <span className="font-bold text-xl leading-none">
                    {money(income, currency, true)}
                </span>

                <Link
                    href="/income"
                    className="group mt-2 flex flex-row items-center gap-0 font-medium text-kumo-subtle text-primary text-xs"
                >
                    <span>Configure income</span>
                    <IconArrowRight
                        stroke={2.5}
                        className="size-3.5 -translate-x-0.5 opacity-0 transition-all group-hover:translate-x-1 group-hover:opacity-100"
                    />
                </Link>
            </div>
        </motion.div>
    );
};

const TotalBudgeted = ({
    income,
    available,
    currency,
}: {
    income: AllocationPlan["monthlyIncome"];
    available: AllocationPlan["monthlyAvailable"];
    currency: string;
}) => {
    const overallocated = available && available < 0;
    const surplus = available && available - income;
    const allocated = income - (available ?? 0);

    return (
        <motion.div layout className="flex w-full flex-row gap-3.5">
            <div className="flex size-11 shrink-0 grow-0 items-center justify-center rounded-lg bg-blue-500/10 text-blue-700 dark:bg-blue-700/30 dark:text-blue-300">
                <IconListDetails stroke={2} className="size-6" />
            </div>

            <div className="flex w-full flex-col gap-1">
                <p className="font-medium text-kumo-subtle text-xs">
                    <span className="hidden lg:inline">Total</span> budgeted
                </p>

                <span className="flex flex-row items-baseline gap-2 font-bold text-xl leading-none">
                    {money(allocated ?? 0, currency, true)}
                    <span className="font-normal text-kumo-subtle/80 text-xs">
                        {percent((allocated / income) * 100, 0)} of income
                    </span>
                </span>

                <ProgressTrack
                    value={income > 0 ? (allocated / income) * 100 : 100}
                    label="Planned income allocated"
                    tone={
                        overallocated
                            ? "red"
                            : (surplus ?? 0) < 0
                              ? "blue"
                              : "optimism"
                    }
                    className="mt-2 h-2 w-full min-w-24 lg:min-w-34 xl:min-w-44"
                    trackColor="#e8ebf1"
                />
            </div>
        </motion.div>
    );
};

const LeftToAllocate = ({
    available,
    currency,
}: {
    available: AllocationPlan["monthlyAvailable"];
    currency: string;
}) => {
    return (
        <motion.div layout className="flex w-full flex-row gap-3.5">
            <div className="flex size-11 shrink-0 grow-0 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-700 dark:bg-indigo-700/30 dark:text-indigo-300">
                <IconPercentage30 stroke={2} className="size-6" />
            </div>

            <div className="flex flex-col gap-1">
                <p className="font-medium text-kumo-subtle text-xs">
                    Left to allocate
                </p>

                <span className="font-bold text-xl leading-none">
                    {money(available ?? 0, currency, true)}
                </span>
            </div>
        </motion.div>
    );
};

const AllocationChart = ({
    plan,
    categories,
    available,
    currency,
}: {
    plan: AllocationPlan;
    categories: ReturnType<typeof budgetGroups>;
    currency: string;
    available: AllocationPlan["monthlyAvailable"];
}) => {
    const chartConfig = (plan.categories ?? []).reduce<ChartConfig>(
        (config, category) => {
            config[category.name] = {
                label: category.name,
                ...(category.colour
                    ? {
                          colors: {
                              light: [category.colour],
                              dark: [rotateHexForDarkMode(category.colour)],
                          },
                      }
                    : {}),
            };

            return config;
        },
        {},
    );
    chartConfig.Unallocated = {
        label: "Unallocated",
        colors: {
            light: ["#00a63e"],
            dark: ["#00a63e"],
        },
    };

    const data = categories.map((category) => {
        const currencies = [
            ...new Set(category.entries.map((entry) => entry.currency)),
        ];
        const monthly = category.entries.reduce(
            (sum, entry) => sum + (entry.monthlyAmount ?? 0),
            0,
        );

        return {
            category: category.category,
            value: monthly,
            formattedValue: money(monthly, currencies[0] ?? currency, true),
            percent: (monthly / (plan.monthlyIncome ?? 1)) * 100,
        };
    });

    data.push({
        category: "Unallocated",
        value: available ?? 0,
        formattedValue: money(available, currency, true),
        percent: ((available ?? 0) / (plan.monthlyIncome ?? 1)) * 100,
    });

    return (
        <motion.div layout className="relative flex size-full flex-row gap-3.5">
            <EChartsPieChart
                className="size-[200px]"
                data={data}
                dataKey="value"
                nameKey="category"
                config={chartConfig}
            >
                <EChartsPieChart.Tooltip />
                <EChartsPieChart.Pie
                    isClickable
                    innerRadius={30}
                    paddingAngle={4}
                    cornerRadius={8}
                >
                    <EChartsPieChart.Tooltip />
                </EChartsPieChart.Pie>
            </EChartsPieChart>

            <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col justify-center pr-6">
                <h2 className="mb-2 font-semibold text-kumo-subtle text-sm">
                    Budget allocation
                </h2>

                {data
                    ?.sort((a, b) => b.value - a.value)
                    ?.slice(0, 5)
                    .map(({ category, value, formattedValue, percent: pc }) => (
                        <div
                            key={category}
                            className="grid grid-cols-12 items-center gap-2 py-1"
                        >
                            <div className="col-span-6 flex flex-row items-center gap-2">
                                <span
                                    className={cn(
                                        "size-2.5 shrink-0 grow-0 rounded-[3px]",
                                    )}
                                    style={{
                                        backgroundColor:
                                            chartConfig[category]?.colors
                                                ?.light?.[0] ?? "#787878",
                                    }}
                                />
                                <span className="truncate text-muted-foreground text-xs">
                                    {category}
                                </span>
                            </div>

                            <span className="col-span-3 ml-auto text-kumo-subtle text-xs tabular-nums">
                                {percent(Number(pc ?? 0), 1)}
                            </span>

                            <span className="col-span-3 ml-auto font-semibold text-primary text-xs tabular-nums">
                                {formattedValue}
                            </span>
                        </div>
                    ))}
            </div>
        </motion.div>
    );
};
