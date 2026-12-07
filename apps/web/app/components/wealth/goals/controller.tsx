"use client";

import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import { type ReactNode, useState } from "react";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealth } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import { goalProgress } from "@/lib/wealth/presentation";
import { today } from "../forms/values";
import { LoadState, RefreshNotice } from "../shared/load-state";
import { Metrics } from "../shared/metrics";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { GoalsList } from "./list";

/** Show the available plan allowance in its own currency alongside saved goals. */
export const GoalsController = ({
    savingsHeading,
    listHeading,
    children,
}: {
    savingsHeading: ReactNode;
    listHeading: ReactNode;
    children: ReactNode;
}): JSX.Element => {
    const [page, setPage] = useState(1);
    const query = useWealth(page, "goals");
    const plan = useBudgetPlan();
    const data = query.data;
    const asOf = today();
    if (!data)
        return (
            <LoadState error={query.error} retry={() => void query.refetch()} />
        );
    const goals = data.goals;
    const completed = goals.filter(
        (goal) => goalProgress(goal, asOf).status === "complete",
    ).length;
    const partial = data.pagination.goals.total > goals.length;

    return (
        <>
            <RefreshNotice
                error={query.error}
                isFetching={query.isFetching}
                retry={() => void query.refetch()}
            />

            <Section>
                <SectionHeader>{savingsHeading}</SectionHeader>

                <SectionContent>
                    <p className="text-2xl font-semibold tabular-nums">
                        {plan.error
                            ? "Plan unavailable"
                            : !plan.data
                              ? "Loading your plan…"
                              : plan.data.monthlyUnallocated === null
                                ? "Complete your budget"
                                : `${money(plan.data.monthlyUnallocated, plan.data.currency)} / month`}
                    </p>

                    {plan.error && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={plan.isFetching}
                            onClick={() => void plan.refetch()}
                        >
                            {plan.isFetching
                                ? "Updating budget plan…"
                                : "Retry budget plan"}
                        </Button>
                    )}

                    <p className="text-sm leading-6 text-kumo-subtle">
                        {!plan.error &&
                        plan.data?.monthlyUnallocated !== null &&
                        (plan.data?.monthlyUnallocated ?? 0) < 0
                            ? "Your planned commitments currently exceed your income. Review the shortfall before setting new saving targets."
                            : "Income left after configured repayments, budget items and planned savings allocations. Include everyday spending first, then decide how to share this amount across your goals. This is not a separate allowance for each goal."}
                    </p>
                </SectionContent>
            </Section>

            {goals.length > 0 && (
                <Metrics
                    items={[
                        {
                            label: partial
                                ? "Goals on this page"
                                : "Your goals",
                            value: goals.length,
                        },
                        {
                            label: "Still saving",
                            value: goals.length - completed,
                            detail: "Targets with money left to set aside",
                        },
                        {
                            label: "Targets reached",
                            value: completed,
                            detail: "Saved amount covers the target",
                        },
                    ]}
                />
            )}

            <GoalsList
                goals={goals}
                plan={plan.error ? undefined : plan.data}
                asOf={asOf}
                pagination={data.pagination.goals}
                onPage={setPage}
                heading={listHeading}
            />

            {children}
        </>
    );
};
