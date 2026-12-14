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
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import {
    IconAlertTriangle,
    IconTrendingDown,
    IconTrendingUp,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { Fragment } from "react";
import { useCashFlow } from "@/lib/transactions/client";
import { assessMonthlySpending } from "@/lib/wealth/budget-spending";
import { money } from "@/lib/wealth/format";
import { Loading } from "../../loading";
import { ProgressTrack } from "../shared/visuals";
import { budgetPlanReviewMessage } from "./balance-status";
import { useBudgetEditor, useBudgetPagePlan } from "./plan-provider";

/**
 * Compares bank spending for the current month with the active allocation preview when their
 * currencies agree.
 */
export const BudgetTabsAside = (): JSX.Element | null => {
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
            <Loading
                label="Loading budget allocation…"
                className="hidden shrink-0 lg:block"
            >
                <div className="flex items-center gap-4 py-2">
                    <div className="space-y-0.5">
                        <p className="text-sm font-medium">Savings target</p>

                        <p className="text-lg font-bold">$1,234.56</p>
                    </div>

                    <Separator orientation="vertical" className="mx-2 w-0.5!" />

                    <div className="space-y-0.5">
                        <p className="text-sm font-medium">Allocated</p>

                        <div className="flex items-center gap-6">
                            <p className="text-lg font-bold">80%</p>

                            <div
                                skullet-block=""
                                className="h-2.5 min-w-38 rounded-full xl:min-w-48"
                            />
                        </div>
                    </div>
                </div>
            </Loading>
        );

    // Prefer the open draft so the assessment follows the amounts being edited
    const allocationPlan = preview ?? plan;
    const spendingAssessment =
        !allocationPlan.incomplete &&
        currentSpending.data &&
        currentSpending.data.currency === allocationPlan.currency &&
        currentSpending.data.coverage.unavailable === 0
            ? assessMonthlySpending(
                  allocationPlan.monthlyExpenses,
                  currentSpending.data.outflow,
                  currentMonth.to,
              )
            : null;
    const budgetOnTrackVsCurrentMonthSpending =
        spendingAssessment?.onTrack ?? null;

    return (
        <div className="relative hidden h-auto w-fit shrink-0 flex-row items-center justify-end lg:flex">
            <div className="flex flex-row items-center justify-end py-2 xl:gap-x-24">
                <div className="flex flex-row items-center gap-4 [&_>_*:last-child[data-slot='separator']]:hidden">
                    {[
                        {
                            label: "Savings target",
                            children: (
                                <span
                                    className={cn(
                                        "text-lg font-bold tabular-nums",
                                        font.figtree.className,
                                    )}
                                >
                                    {money(
                                        allocationPlan.monthlySavings,
                                        allocationPlan.currency,
                                    )}
                                </span>
                            ),
                            showLabel: true,
                        },
                        {
                            label: "Allocated",
                            children: (
                                <BudgetAllocationIndicator
                                    plan={plan}
                                    allocationPlan={allocationPlan}
                                />
                            ),
                            showLabel: true,
                        },
                    ].map(({ label, children, showLabel }) => (
                        <Fragment key={label}>
                            <div key={label} className="space-y-0.5">
                                {showLabel && (
                                    <p className="text-sm font-medium text-[#717c9d]">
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
                                            "flex flex-row items-center gap-2 rounded-md border px-3 py-1.75 text-[14px] font-bold",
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
                                    {money(
                                        currentSpending.data.outflow,
                                        allocationPlan.currency,
                                    )}{" "}
                                    of{" "}
                                    {money(
                                        spendingAssessment.expectedToDate,
                                        allocationPlan.currency,
                                    )}{" "}
                                    expected by today. At your current daily
                                    pace, you&apos;re projected to spend{" "}
                                    {money(
                                        spendingAssessment.projectedTotal,
                                        allocationPlan.currency,
                                    )}{" "}
                                    of your{" "}
                                    {money(
                                        allocationPlan.monthlyExpenses,
                                        allocationPlan.currency,
                                    )}{" "}
                                    monthly budget.
                                </p>
                            </TooltipContent>
                        </Tooltip>
                    )}
            </div>
        </div>
    );
};

/**
 * Shows how much of the plan's income is allocated and distinguishes a shortfall from a
 * remainder.
 *
 * @param props - The saved plan and the allocation currently being previewed.
 */
const BudgetAllocationIndicator = ({
    plan,
    allocationPlan,
}: {
    plan: AllocationPlan;
    allocationPlan: AllocationPlan;
}) => {
    const income = allocationPlan.monthlyIncome;
    const surplus = allocationPlan.monthlyUnallocated;
    const allocated =
        allocationPlan.monthlyExpenses + allocationPlan.monthlySavings;
    const overallocated = allocated > income;

    return (
        <div className="flex flex-row items-center gap-6">
            {(income > 0 || overallocated) && surplus !== null ? (
                <>
                    <p
                        className={cn(
                            "flex items-center gap-1.5 text-lg font-bold tabular-nums",
                            font.figtree.className,
                            overallocated && "text-red-700 dark:text-red-400",
                        )}
                    >
                        {income > 0
                            ? `${((allocated / income) * 100).toFixed(0)}%`
                            : "No income"}

                        {overallocated && (
                            <IconAlertTriangle
                                className="size-4"
                                aria-label="Planned spending and savings exceed monthly income"
                            />
                        )}
                    </p>

                    <ProgressTrack
                        value={income > 0 ? (allocated / income) * 100 : 100}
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
                <span className="text-sm leading-5 text-kumo-subtle">
                    {budgetPlanReviewMessage(plan)}
                </span>
            )}
        </div>
    );
};
