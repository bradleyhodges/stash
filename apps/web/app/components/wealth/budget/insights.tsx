import type { AllocationPlan } from "@repo/database/budget/allocation-types";
import {
    IconArrowDownLeft,
    IconArrowUpRight,
    IconScale,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { ProgressTrack, ToneBadge } from "../wealth-visuals";
import { BudgetBreakdown } from "./breakdown";

export function BudgetInsights({
    plan,
    balanceHeading,
    breakdownHeading,
}: {
    plan: AllocationPlan;
    balanceHeading: ReactNode;
    breakdownHeading: ReactNode;
}) {
    const {
        monthlyIncome: income,
        monthlyExpenses: spending,
        monthlyUnallocated: surplus,
    } = plan;
    const hasPlan = income > 0 || spending > 0;
    const allocated = spending + plan.monthlySavings;
    const missing = plan.entries.filter(
        (entry) => entry.active && entry.currency === "AUD" && entry.issue,
    ).length;
    return (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <Section>
                <SectionHeader>{balanceHeading}</SectionHeader>
                <SectionContent>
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
                    <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-kumo-subtle">
                            Reserved for savings
                        </span>
                        <strong className="tabular-nums">
                            {money(plan.monthlySavings)}
                        </strong>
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
                            <IconScale
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {surplus === null
                                ? "Needs review"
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
                                value={(allocated / income) * 100}
                                label="Planned income allocated"
                                tone={(surplus ?? 0) < 0 ? "amber" : "blue"}
                            />
                            <p className="text-kumo-subtle text-sm tabular-nums">
                                {((allocated / income) * 100).toFixed(0)}% of
                                planned income allocated to costs and savings
                            </p>
                        </>
                    ) : (
                        <p className="text-kumo-subtle text-sm leading-5">
                            {missing
                                ? `${missing} linked ${missing === 1 ? "source needs" : "sources need"} an amount or status review. Known amounts are shown above; available money is hidden until these are resolved.`
                                : plan.allocations.some(
                                        (a) => a.enabled && a.issue,
                                    )
                                  ? "Review the linked goals in your savings allocations. Available money is hidden until these are resolved."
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
                            Add groceries, utilities, insurance and other
                            everyday costs in Budget items before treating the
                            remainder as savings.
                        </p>
                    )}
                    {plan.excludedCurrencies.length > 0 && (
                        <p className="text-kumo-subtle text-sm">
                            {plan.excludedCurrencies.join(", ")} amounts are
                            excluded from this AUD summary.
                        </p>
                    )}
                </SectionContent>
            </Section>
            <BudgetBreakdown plan={plan} heading={breakdownHeading} />
        </div>
    );
}
