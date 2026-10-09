import type { BudgetPlan } from "@repo/database/budget/types";
import {
    IconArrowDownLeft,
    IconArrowUpRight,
    IconScale,
} from "@tabler/icons-react";
import { money } from "@/lib/wealth/format";
import { ProgressTrack, ToneBadge } from "./wealth-visuals";
import { Section } from "./workspace";

export function BudgetInsights({ plan }: { plan: BudgetPlan }) {
    const {
        monthlyIncome: income,
        monthlyExpenses: spending,
        monthlyAvailable: surplus,
    } = plan;
    const expenses = plan.entries
        .filter(
            (entry) =>
                entry.active &&
                entry.currency === "AUD" &&
                entry.direction === "expense" &&
                entry.monthlyAmount !== null,
        )
        .sort((a, b) => (b.monthlyAmount ?? 0) - (a.monthlyAmount ?? 0));
    const largest = expenses.slice(0, 4);
    const hasPlan = income > 0 || spending > 0;
    const remainder = expenses
        .slice(4)
        .reduce((sum, item) => sum + (item.monthlyAmount ?? 0), 0);
    const missing = plan.entries.filter(
        (entry) => entry.active && entry.currency === "AUD" && entry.issue,
    ).length;
    return (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <Section
                title="Your monthly balance"
                description="Your current income and commitments · monthly average in AUD"
                help="Includes take-home employment pay, rent, loan repayments and your budget items. Weekly amounts use 52 payments per year; fortnightly amounts use 26. Gross salary, bonuses and employer super are excluded. Upcoming sources join the totals on their start date. Filters do not change these totals."
            >
                <div className="grid grid-cols-2 gap-5 border-kumo-line border-b pb-5">
                    <div>
                        <span className="flex items-center gap-1.5 text-kumo-subtle text-sm">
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
                        <span className="flex items-center gap-1.5 text-kumo-subtle text-sm">
                            <IconArrowUpRight
                                className="size-4 text-primary dark:text-blue-400"
                                aria-hidden="true"
                            />
                            Planned spending
                        </span>
                        <p className="mt-2 font-semibold text-xl tabular-nums">
                            {money(spending)}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <p className="text-kumo-subtle text-sm">
                            {(surplus ?? 0) < 0
                                ? "Planned shortfall"
                                : "Left to allocate"}
                        </p>
                        <p
                            className={`mt-1 font-semibold text-2xl tabular-nums ${surplus === null || surplus < 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}
                        >
                            {surplus === null
                                ? "Complete your plan"
                                : money(Math.abs(surplus))}
                        </p>
                    </div>
                    <ToneBadge
                        tone={
                            surplus === null
                                ? "amber"
                                : !hasPlan
                                  ? "blue"
                                  : (surplus ?? 0) < 0
                                    ? "amber"
                                    : "green"
                        }
                    >
                        <IconScale className="size-3.5" aria-hidden="true" />
                        {surplus === null
                            ? "Missing amounts"
                            : !hasPlan
                              ? "Ready to plan"
                              : (surplus ?? 0) < 0
                                ? "Above planned income"
                                : (surplus ?? 0) > 0
                                  ? "Room in your plan"
                                  : "Balanced plan"}
                    </ToneBadge>
                </div>
                {income > 0 && surplus !== null ? (
                    <>
                        <ProgressTrack
                            value={(spending / income) * 100}
                            label="Planned income allocated to spending"
                            tone={(surplus ?? 0) < 0 ? "amber" : "blue"}
                        />
                        <p className="text-kumo-subtle text-sm tabular-nums">
                            {((spending / income) * 100).toFixed(0)}% of planned
                            income allocated to spending
                        </p>
                    </>
                ) : (
                    <p className="text-kumo-subtle text-sm leading-5">
                        {missing
                            ? `${missing} linked ${missing === 1 ? "source needs" : "sources need"} an amount or status review. Known amounts are shown above; available money is hidden until these are resolved.`
                            : "Configure take-home pay and rent in Income to compare them with your regular costs."}
                    </p>
                )}
                {!plan.entries.some(
                    (entry) =>
                        entry.active &&
                        entry.currency === "AUD" &&
                        entry.direction === "expense" &&
                        entry.source === "budget",
                ) && (
                    <p className="rounded-lg bg-primary/5 p-3 text-sm leading-6">
                        Add groceries, utilities, insurance and other everyday
                        costs below before treating the remainder as savings.
                    </p>
                )}
                {plan.excludedCurrencies.length > 0 && (
                    <p className="text-kumo-subtle text-sm">
                        {plan.excludedCurrencies.join(", ")} amounts are
                        excluded from this AUD summary.
                    </p>
                )}
            </Section>
            <Section
                title="Where your plan goes"
                description="Largest recurring expenses · monthly equivalent"
                help="Ranks all current AUD loan repayments and planned expenses, including items linked to vehicles. Linked records are counted once. This shows your plan, not actual spending."
            >
                {largest.length ? (
                    <div className="space-y-4">
                        {largest.map((item) => (
                            <div key={item.id} className="space-y-2">
                                <div className="flex justify-between gap-4 text-sm">
                                    <span
                                        className="min-w-0 truncate"
                                        title={item.name}
                                    >
                                        {item.name}
                                    </span>
                                    <span className="shrink-0 font-medium tabular-nums">
                                        {money(item.monthlyAmount ?? 0)}
                                    </span>
                                </div>
                                <ProgressTrack
                                    value={
                                        spending > 0
                                            ? ((item.monthlyAmount ?? 0) /
                                                  spending) *
                                              100
                                            : 0
                                    }
                                    label={`${item.name} share of planned spending`}
                                    tone="blue"
                                />
                            </div>
                        ))}
                        {remainder > 0 && (
                            <div className="flex justify-between gap-4 border-kumo-line border-t pt-3 text-kumo-subtle text-sm">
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
