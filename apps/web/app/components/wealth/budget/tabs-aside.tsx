"use client";

import { currentFlowMonth } from "@repo/database/transactions/cash-flow";
import { Separator } from "@repo/design-system/components/separator";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconAlertTriangle,
    IconTrendingDown,
    IconTrendingUp,
} from "@tabler/icons-react";
import { Fragment } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { assessMonthlySpending } from "@/lib/wealth/budget-spending";
import { money } from "@/lib/wealth/format";
import { ProgressTrack } from "../shared/visuals";
import { useBudgetEditor, useBudgetPagePlan } from "./plan-provider";

export function BudgetTabsAside() {
    const { data: plan, error } = useBudgetPagePlan();
    const { preview } = useBudgetEditor();
    const currentMonth = currentFlowMonth();
    const currentSpending = useCashFlow({
        ...currentMonth,
        account: "",
        search: "",
    });
    if (!plan)
        return error ? null : (
            <div aria-hidden="true" className="flex items-center gap-8 py-2">
                <div className="space-y-1">
                    <div className="h-4 w-24 rounded bg-kumo-tint motion-safe:animate-pulse" />
                    <div className="h-6 w-16 rounded bg-kumo-tint motion-safe:animate-pulse" />
                </div>
                <div className="space-y-1">
                    <div className="h-4 w-20 rounded bg-kumo-tint motion-safe:animate-pulse" />
                    <div className="h-6 w-36 rounded bg-kumo-tint motion-safe:animate-pulse" />
                </div>
            </div>
        );
    const allocationPlan = preview ?? plan;
    const income = allocationPlan.monthlyIncome;
    const surplus = allocationPlan.monthlyUnallocated;
    const allocated =
        allocationPlan.monthlyExpenses + allocationPlan.monthlySavings;
    const overallocated = allocated > income;
    const missing = plan.entries.filter(
        (entry) => entry.active && entry.currency === "AUD" && entry.issue,
    ).length;
    const spendingAssessment =
        !plan.incomplete &&
        currentSpending.data &&
        currentSpending.data.coverage.unavailable === 0
            ? assessMonthlySpending(
                  plan.monthlyExpenses,
                  currentSpending.data.outflow,
                  currentMonth.to,
              )
            : null;
    const budgetOnTrackVsCurrentMonthSpending =
        spendingAssessment?.onTrack ?? null;

    return (
        <div className="relative flex h-auto w-fit shrink-0 flex-row items-center justify-end">
            <div className="flex flex-row items-center justify-end py-2 xl:gap-x-24">
                <div className="flex flex-row items-center gap-4 [&_>_*:last-child[data-slot='separator']]:hidden">
                    {[
                        {
                            label: "Savings target",
                            children: (
                                <span
                                    className={cn(
                                        "font-bold text-lg tabular-nums",
                                        font.figtree.className,
                                    )}
                                >
                                    {money(allocationPlan.monthlySavings)}
                                </span>
                            ),
                            showLabel: true,
                        },
                        {
                            label: "Allocated",
                            children: (
                                <div className="flex flex-row items-center gap-6">
                                    {(income > 0 || overallocated) &&
                                    surplus !== null ? (
                                        <>
                                            <p
                                                className={cn(
                                                    "flex items-center gap-1.5 font-bold text-lg tabular-nums",
                                                    font.figtree.className,
                                                    overallocated &&
                                                        "text-red-700 dark:text-red-400",
                                                )}
                                            >
                                                {income > 0
                                                    ? `${(
                                                          (allocated / income) *
                                                              100
                                                      ).toFixed(0)}%`
                                                    : "No income"}
                                                {overallocated && (
                                                    <IconAlertTriangle
                                                        className="size-4"
                                                        aria-label="Planned spending and savings exceed monthly income"
                                                    />
                                                )}
                                            </p>

                                            <ProgressTrack
                                                value={
                                                    income > 0
                                                        ? (allocated / income) *
                                                          100
                                                        : 100
                                                }
                                                label="Planned income allocated"
                                                tone={
                                                    overallocated
                                                        ? "red"
                                                        : (surplus ?? 0) < 0
                                                          ? "amber"
                                                          : "optimism"
                                                }
                                                className="h-2.5 min-w-28 lg:min-w-38 xl:min-w-48"
                                                trackColor="#e8ebf1"
                                            />
                                        </>
                                    ) : (
                                        <span className="text-kumo-subtle text-sm leading-5">
                                            {missing
                                                ? `${missing} linked ${missing === 1 ? "source needs" : "sources need"} an amount or status review. Known amounts are shown above; available money is hidden until these are resolved.`
                                                : plan?.allocations.some(
                                                        (a) =>
                                                            a.enabled &&
                                                            a.issue,
                                                    )
                                                  ? "Review the linked goals in your savings allocations. Available money is hidden until these are resolved."
                                                  : "Configure take-home pay and rent in Income to compare them with your regular costs."}
                                        </span>
                                    )}
                                </div>
                            ),
                            showLabel: true,
                        },
                    ].map(({ label, children, showLabel }) => (
                        <Fragment key={label}>
                            <div key={label} className="space-y-0.5">
                                {showLabel && (
                                    <p className="font-medium text-[#717c9d] text-sm">
                                        {label}
                                    </p>
                                )}
                                {children}
                            </div>

                            <Separator
                                orientation="vertical"
                                className="mx-2 w-0.5! rounded-[100px]!"
                            />
                        </Fragment>
                    ))}
                </div>

                {budgetOnTrackVsCurrentMonthSpending !== null &&
                    spendingAssessment &&
                    currentSpending.data && (
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <button
                                        type="button"
                                        className={cn(
                                            "flex flex-row items-center gap-2 rounded-md border px-3 py-1.75 font-semibold text-[14px]",
                                            budgetOnTrackVsCurrentMonthSpending
                                                ? "border-green-600/10 bg-green-500/5 text-emerald-600"
                                                : "border-red-600/10 bg-red-500/5 text-red-700",
                                        )}
                                    >
                                        {budgetOnTrackVsCurrentMonthSpending ? (
                                            <>
                                                <IconTrendingUp
                                                    stroke={2}
                                                    className="size-5"
                                                />
                                                <span>On track</span>
                                            </>
                                        ) : (
                                            <>
                                                <IconTrendingDown
                                                    stroke={2}
                                                    className="size-5"
                                                />
                                                <span>Not on track</span>
                                            </>
                                        )}
                                    </button>
                                }
                            />

                            <TooltipContent className="max-w-72 text-center">
                                <p>
                                    You&apos;ve spent{" "}
                                    {money(currentSpending.data.outflow)} of{" "}
                                    {money(spendingAssessment.expectedToDate)}{" "}
                                    expected by today. At your current daily
                                    pace, you&apos;re projected to spend{" "}
                                    {money(spendingAssessment.projectedTotal)}{" "}
                                    of your {money(plan.monthlyExpenses)}{" "}
                                    monthly budget.
                                </p>
                            </TooltipContent>
                        </Tooltip>
                    )}
            </div>
        </div>
    );
}
