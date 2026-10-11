"use client";
import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/database/budget/allocation-types";
import { PLAN_FREQUENCIES } from "@repo/database/budget/schedule";
import type { PlanSource } from "@repo/database/budget/types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Separator } from "@repo/design-system/components/separator";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@repo/design-system/components/table";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconArchive,
    IconArrowUpRight,
    IconPencil,
    IconRefresh,
    IconSearch,
    IconTrendingDown,
    IconTrendingUp,
    IconWallet,
} from "@tabler/icons-react";
import { Fragment, useEffect, useState } from "react";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type { Budget, Frequency } from "@/lib/wealth/types";
import { BudgetAssignmentDialog } from "../budget-assignment";
import { BudgetInsights } from "../budget-insights";
import { BudgetPayday } from "../budget-payday";
import { BudgetSavings } from "../budget-savings";
import { CollectionFooter } from "../collection-footer";
import { CurrencyField, RecurringAmount } from "../common-fields";
import { ProgressTrack } from "../wealth-visuals";

export const BudgetTabsAside = () => {
    const query = useBudgetPlan();
    const [plan, setPlan] = useState<AllocationPlan | null>(null);
    const [income, setIncome] = useState<number | null>(null);
    const [spending, setSpending] = useState<number | null>(null);
    const [surplus, setSurplus] = useState<number | null>(null);
    const [allocated, setAllocated] = useState<number>(0);
    const [missing, setMissing] = useState<number | null>(null);
    const [hasPlan, setHasPlan] = useState<boolean | null>(null);
    const data = query.data;
    const entries =
        data?.entries.filter(
            (entry) => !entry.endDate || entry.endDate >= data.asOf,
        ) ?? [];
    const linkedCount = entries.filter(
        (entry) => entry.source !== "budget",
    ).length;

    useEffect(() => {
        if (data) {
            setPlan(data);
            setIncome(data.monthlyIncome);
            setSpending(data.monthlyExpenses);
            setSurplus(data.monthlyUnallocated);
            setAllocated(data.monthlyExpenses + data.monthlySavings);
            setMissing(
                data.entries.filter(
                    (entry) =>
                        entry.active && entry.currency === "AUD" && entry.issue,
                ).length,
            );
            setHasPlan(data.monthlyIncome > 0 || data.monthlyExpenses > 0);
        }
    }, [data]);

    const budgetOnTrackVsCurrentMonthSpending = false;

    return (
        <div className="relative flex h-auto w-fit shrink-0 flex-row items-center justify-end">
            {!data ? (
                <AsideLoadState
                    error={query.error}
                    retry={() => void query.refetch()}
                />
            ) : (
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
                                        {money(data.monthlySavings)}
                                    </span>
                                ),
                                showLabel: true,
                            },
                            {
                                label: "Allocated",
                                children: (
                                    <div className="flex flex-row items-center gap-6">
                                        {income &&
                                        income > 0 &&
                                        surplus !== null ? (
                                            <>
                                                <p
                                                    className={cn(
                                                        "font-bold text-lg tabular-nums",
                                                        font.figtree.className,
                                                    )}
                                                >
                                                    {(
                                                        (allocated / income) *
                                                        100
                                                    ).toFixed(0)}
                                                    %
                                                </p>

                                                <ProgressTrack
                                                    value={
                                                        (allocated / income) *
                                                        100
                                                    }
                                                    label="Planned income allocated"
                                                    tone={
                                                        (surplus ?? 0) < 0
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

                    <Tooltip>
                        <TooltipTrigger
                            render={
                                <div
                                    tabIndex={0}
                                    role="button"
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
                                </div>
                            }
                        />

                        <TooltipContent className="max-w-58 text-center">
                            <p>
                                {budgetOnTrackVsCurrentMonthSpending
                                    ? "Your spending this month is on track with your budget!"
                                    : "You've spent more this month than you allocated in your budget :("}
                            </p>
                        </TooltipContent>
                    </Tooltip>
                </div>
            )}
        </div>
    );
};

export function AsideLoadState({
    error,
    retry,
}: {
    error?: Error | null;
    retry: () => void;
}) {
    if (error)
        return (
            <div role="alert" className="space-y-4 py-10">
                <h2 className="font-medium">
                    Your financial information couldn’t be loaded
                </h2>
                <p className="text-kumo-subtle text-sm">{error.message}</p>
                <Button
                    variant="secondary"
                    onClick={retry}
                    icon={<IconRefresh className="size-4" />}
                >
                    Try again
                </Button>
            </div>
        );

    return (
        <div className="flex flex-row items-center justify-end rounded py-2 xl:gap-x-24">
            <div className="flex flex-row items-center gap-4 rounded [&amp;_&gt;_*:last-child[data-slot='separator']]:hidden">
                <div className="space-y-0.5 rounded">
                    <div
                        className="rounded bg-kumo-tint motion-safe:animate-pulse"
                        style={{ width: 84, height: 15 }}
                    />
                    <div
                        className="rounded bg-kumo-tint motion-safe:animate-pulse"
                        style={{ width: 43, height: 19 }}
                    />
                </div>

                <div
                    data-orientation="vertical"
                    data-slot="separator"
                    className="g-border mx-2 w-0.5! shrink-0 rounded bg-kumo-tint data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch motion-safe:animate-pulse"
                />

                <div className="space-y-0.5 rounded">
                    <div
                        className="rounded bg-kumo-tint motion-safe:animate-pulse"
                        style={{ width: 84, height: 15 }}
                    />
                    <div className="flex flex-row items-center gap-6 rounded">
                        <div
                            className="rounded bg-kumo-tint motion-safe:animate-pulse"
                            style={{ width: 26, height: 20 }}
                        />
                        <div
                            style={{ width: 199, height: 10 }}
                            className="flex h-2.5 w-full min-w-28 overflow-hidden rounded-full bg-kumo-tint motion-safe:animate-pulse lg:min-w-38 xl:min-w-48"
                        />
                    </div>
                </div>

                <div
                    data-orientation="vertical"
                    data-slot="separator"
                    className="mx-2 w-0.5! shrink-0 rounded bg-border bg-kumo-tint data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch motion-safe:animate-pulse"
                />
            </div>

            <div
                className="rounded border bg-kumo-tint motion-safe:animate-pulse"
                style={{ width: 139, height: 40 }}
            />
        </div>
    );
}
