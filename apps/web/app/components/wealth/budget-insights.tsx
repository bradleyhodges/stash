import {
    IconArrowDownLeft,
    IconArrowUpRight,
    IconScale,
} from "@tabler/icons-react";
import { money } from "@/lib/wealth/format";
import { budgetOverview, monthlyAmount } from "@/lib/wealth/presentation";
import type { Budget } from "@/lib/wealth/types";
import { ProgressTrack, ToneBadge } from "./wealth-visuals";
import { Section } from "./workspace";

export function BudgetInsights({
    items,
    partial,
}: {
    items: Budget[];
    partial: boolean;
}) {
    const { income, spending, surplus, expenses, excluded } =
        budgetOverview(items);
    const largest = expenses.slice(0, 4);
    const hasPlan = income > 0 || spending > 0;
    const remainder = expenses
        .slice(4)
        .reduce((sum, item) => sum + monthlyAmount(item), 0);
    return (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <Section
                title="Your monthly balance"
                description={`${partial ? "This page only · " : ""}Planned amounts in AUD, averaged across the year.`}
                help="Weekly amounts use 52 payments per year; fortnightly amounts use 26. This compares your plan, not actual income or spending. Filters below do not change these totals."
            >
                <div className="grid grid-cols-2 gap-5 border-kumo-line border-b pb-5">
                    <div>
                        <span className="flex items-center gap-1.5 text-kumo-subtle text-xs">
                            <IconArrowDownLeft
                                className="size-4 text-emerald-600"
                                aria-hidden="true"
                            />
                            Income
                        </span>
                        <p className="mt-2 font-semibold text-xl tabular-nums">
                            {money(income)}
                        </p>
                    </div>
                    <div>
                        <span className="flex items-center gap-1.5 text-kumo-subtle text-xs">
                            <IconArrowUpRight
                                className="size-4 text-violet-600"
                                aria-hidden="true"
                            />
                            Spending
                        </span>
                        <p className="mt-2 font-semibold text-xl tabular-nums">
                            {money(spending)}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="text-kumo-subtle text-xs">
                            {surplus < 0
                                ? "Planned shortfall"
                                : "Left to allocate"}
                        </p>
                        <p
                            className={`mt-1 font-semibold text-2xl tabular-nums ${surplus < 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}
                        >
                            {money(Math.abs(surplus))}
                        </p>
                    </div>
                    <ToneBadge
                        tone={
                            !hasPlan ? "blue" : surplus < 0 ? "amber" : "green"
                        }
                    >
                        <IconScale className="size-3.5" aria-hidden="true" />
                        {!hasPlan
                            ? "Ready to plan"
                            : surplus < 0
                              ? "Above planned income"
                              : surplus > 0
                                ? "Room in your plan"
                                : "Balanced plan"}
                    </ToneBadge>
                </div>
                {income > 0 ? (
                    <>
                        <ProgressTrack
                            value={(spending / income) * 100}
                            label="Planned income allocated to spending"
                            tone={surplus < 0 ? "amber" : "violet"}
                        />
                        <p className="text-kumo-subtle text-xs tabular-nums">
                            {((spending / income) * 100).toFixed(0)}% of planned
                            income allocated to spending
                        </p>
                    </>
                ) : (
                    <p className="text-kumo-subtle text-xs leading-5">
                        Add planned income to compare it with your regular
                        costs.
                    </p>
                )}
                {excluded > 0 && (
                    <p className="text-kumo-subtle text-xs">
                        {excluded} non-AUD{" "}
                        {excluded === 1 ? "item is" : "items are"} excluded from
                        this summary.
                    </p>
                )}
            </Section>
            <Section
                title="Where your plan goes"
                description="Largest recurring expenses · monthly equivalent"
                help="Ranks the AUD expenses loaded on this page. This is a breakdown of planned costs, not categories inferred from your transactions."
            >
                {largest.length ? (
                    <div className="space-y-4">
                        {largest.map((item, index) => (
                            <div key={item.id} className="space-y-2">
                                <div className="flex justify-between gap-4 text-sm">
                                    <span
                                        className="min-w-0 truncate"
                                        title={item.name}
                                    >
                                        {item.name}
                                    </span>
                                    <span className="shrink-0 font-medium tabular-nums">
                                        {money(monthlyAmount(item))}
                                    </span>
                                </div>
                                <ProgressTrack
                                    value={
                                        spending > 0
                                            ? (monthlyAmount(item) / spending) *
                                              100
                                            : 0
                                    }
                                    label={`${item.name} share of planned spending`}
                                    tone={index % 2 ? "violet" : "blue"}
                                />
                            </div>
                        ))}
                        {remainder > 0 && (
                            <div className="flex justify-between gap-4 border-kumo-line border-t pt-3 text-kumo-subtle text-xs">
                                <span>Other expenses</span>
                                <span className="tabular-nums">
                                    {money(remainder)}
                                </span>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex min-h-36 flex-col justify-center gap-2 text-sm">
                        <p className="font-medium">
                            Make the recurring costs visible
                        </p>
                        <p className="max-w-sm text-kumo-subtle leading-6">
                            Add rent, bills or subscriptions below. Your largest
                            planned costs will appear here.
                        </p>
                    </div>
                )}
            </Section>
        </div>
    );
}
