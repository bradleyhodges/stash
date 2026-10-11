"use client";

import { Separator } from "@repo/design-system/components/separator";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { money } from "@/lib/wealth/format";
import { ProgressTrack } from "../wealth-visuals";
import { useBudgetPagePlan } from "./plan-provider";

export function BudgetTabsAside() {
    const { data: plan, error } = useBudgetPagePlan();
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
    const income = plan.monthlyIncome;
    const surplus = plan.monthlyUnallocated;
    const allocated = plan.monthlyExpenses + plan.monthlySavings;
    const missing = plan.entries.filter(
        (entry) => entry.active && entry.currency === "AUD" && entry.issue,
    ).length;
    return (
        <div className="relative flex min-w-0 flex-wrap items-center justify-end gap-4 py-2">
            <div className="space-y-0.5">
                <p className="font-medium text-[#717c9d] text-sm">
                    Savings target
                </p>
                <span
                    className={cn(
                        "font-bold text-lg tabular-nums",
                        font.figtree.className,
                    )}
                >
                    {money(plan.monthlySavings)}
                </span>
            </div>
            <Separator
                orientation="vertical"
                className="mx-2 w-0.5! rounded-[100px]!"
            />
            <div className="min-w-0 space-y-0.5">
                <p className="font-medium text-[#717c9d] text-sm">Allocated</p>
                {income > 0 && surplus !== null ? (
                    <div className="flex flex-wrap items-center gap-6">
                        <p
                            className={cn(
                                "font-bold text-lg tabular-nums",
                                font.figtree.className,
                            )}
                        >
                            {((allocated / income) * 100).toFixed(0)}%
                        </p>
                        <ProgressTrack
                            value={(allocated / income) * 100}
                            label="Planned income allocated"
                            tone={surplus < 0 ? "amber" : "optimism"}
                            className="h-2.5 min-w-28 lg:min-w-38 xl:min-w-48"
                            trackColor="#e8ebf1"
                        />
                    </div>
                ) : (
                    <p className="max-w-md text-kumo-subtle text-sm leading-5">
                        {missing
                            ? `${missing} linked ${missing === 1 ? "source needs" : "sources need"} an amount or status review. Known amounts are shown above; available money is hidden until these are resolved.`
                            : plan.allocations.some(
                                    (allocation) =>
                                        allocation.enabled && allocation.issue,
                                )
                              ? "Review the linked goals in your savings allocations. Available money is hidden until these are resolved."
                              : "Configure take-home pay and rent in Income to compare them with your regular costs."}
                    </p>
                )}
            </div>
        </div>
    );
}
