import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import {
    IconArrowDownLeft,
    IconArrowUpRight,
    IconScale,
} from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { ProgressTrack, ToneBadge } from "../../shared/visuals";
import {
    budgetBalanceStatus,
    budgetPlanReviewMessage,
} from "../balance-status";
import { BudgetBreakdown } from "./breakdown";

/**
 * Summarizes the balance of planned income, spending and savings and supplies the planned
 * breakdown.
 *
 * @param props - The current plan and any section headings.
 */
export const BudgetInsights = ({
    plan,
    balanceHeading,
    breakdownHeading,
}: {
    plan: AllocationPlan;
    balanceHeading: ReactNode;
    breakdownHeading: ReactNode;
}): JSX.Element => {
    const {
        monthlyIncome: income,
        monthlyExpenses: spending,
        monthlyUnallocated: surplus,
    } = plan;
    const allocated = spending + plan.monthlySavings;
    const status = budgetBalanceStatus(income, spending, surplus);

    return (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <Section>
                <SectionHeader>{balanceHeading}</SectionHeader>

                <SectionContent>
                    <div className="grid grid-cols-2 gap-5 border-b border-kumo-line pb-5">
                        <div>
                            <span className="flex items-center gap-1.5 text-sm text-kumo-subtle">
                                <IconArrowDownLeft
                                    className="size-4 text-emerald-600"
                                    aria-hidden="true"
                                />
                                Income
                            </span>

                            <p className="mt-2 text-xl font-semibold tabular-nums">
                                {money(income, plan.currency)}
                            </p>
                        </div>

                        <div>
                            <span className="flex items-center gap-1.5 text-sm text-kumo-subtle">
                                <IconArrowUpRight
                                    className="size-4 text-primary dark:text-blue-400"
                                    aria-hidden="true"
                                />
                                Planned spending
                            </span>

                            <p className="mt-2 text-xl font-semibold tabular-nums">
                                {money(spending, plan.currency)}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-kumo-subtle">
                            Reserved for savings
                        </span>

                        <strong className="tabular-nums">
                            {money(plan.monthlySavings, plan.currency)}
                        </strong>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <p className="text-sm text-kumo-subtle">
                                {(surplus ?? 0) < 0
                                    ? "Planned shortfall"
                                    : "Left to allocate"}
                            </p>

                            <p
                                className={`mt-1 text-2xl font-semibold tabular-nums ${surplus === null || surplus < 0 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"}`}
                            >
                                {surplus === null
                                    ? "Complete your plan"
                                    : money(Math.abs(surplus), plan.currency)}
                            </p>
                        </div>

                        <ToneBadge tone={status.tone}>
                            <IconScale
                                className="size-3.5"
                                aria-hidden="true"
                            />

                            {status.label}
                        </ToneBadge>
                    </div>

                    {income > 0 && surplus !== null ? (
                        <>
                            <ProgressTrack
                                value={(allocated / income) * 100}
                                label="Planned income allocated"
                                tone={(surplus ?? 0) < 0 ? "amber" : "blue"}
                            />

                            <p className="text-sm text-kumo-subtle tabular-nums">
                                {((allocated / income) * 100).toFixed(0)}% of
                                planned income allocated to costs and savings
                            </p>
                        </>
                    ) : (
                        <p className="text-sm leading-5 text-kumo-subtle">
                            {budgetPlanReviewMessage(plan)}
                        </p>
                    )}

                    {!plan.entries.some(
                        (entry) =>
                            entry.active &&
                            entry.currency === plan.currency &&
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
                        <p className="text-sm text-kumo-subtle">
                            {plan.excludedCurrencies.join(", ")} amounts are
                            excluded from this {plan.currency} summary.
                        </p>
                    )}
                </SectionContent>
            </Section>

            <BudgetBreakdown plan={plan} heading={breakdownHeading} />
        </div>
    );
};
