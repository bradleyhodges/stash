import { Button } from "@repo/design-system/components/button";
import type {
    AllocationPlan,
    ResolvedAllocation,
} from "@repo/shared/budget/allocation-types";
import {
    IconPencil,
    IconPigMoney,
    IconPlane,
    IconPlus,
    IconShieldCheck,
    IconTarget,
    IconTrendingUp,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../shared/section";
import { TextLink } from "../../shared/text-link";
import { AllocationDialog } from "../allocation-dialog";

const PRESET_ICONS = {
    cash_savings: IconPigMoney,
    emergency_fund: IconShieldCheck,
    holiday: IconPlane,
    investments: IconTrendingUp,
    custom: IconTarget,
} satisfies Record<ResolvedAllocation["preset"], typeof IconTarget>;

/** Shows monthly savings contributions and projects any remaining budget allowance. */
export const BudgetSavingsGoals = ({
    plan,
}: {
    plan: AllocationPlan;
}): JSX.Element => {
    const surplus = plan.monthlyUnallocated ?? 0;

    return (
        <Section>
            <SectionHeader className="min-h-11 gap-2 px-4 py-2 sm:px-4">
                <SectionTitle>Savings goals</SectionTitle>

                <AllocationDialog
                    plan={plan}
                    trigger={
                        <Button variant="secondary" size="sm" icon={IconPlus}>
                            Add goal
                        </Button>
                    }
                />
            </SectionHeader>

            <SectionContent className="space-y-0 px-4 py-0 sm:p-0 sm:px-4">
                {plan.allocations.length ? (
                    <ul className="divide-y divide-kumo-hairline">
                        {plan.allocations.map((allocation) => (
                            <SavingsGoalRow
                                key={allocation.id}
                                plan={plan}
                                allocation={allocation}
                            />
                        ))}
                    </ul>
                ) : (
                    <p className="py-3 text-sm leading-5 text-kumo-subtle">
                        Add a goal to set aside part of your monthly income.
                    </p>
                )}

                <footer className="space-y-1.5 border-t border-kumo-line py-3 text-sm leading-5 text-kumo-subtle">
                    {surplus > 0 && (
                        <p>
                            If you save the unallocated{" "}
                            {money(surplus, plan.currency)} each month, you
                            could save an extra{" "}
                            <strong className="font-semibold text-kumo-default">
                                {money(surplus * 12, plan.currency)}
                            </strong>{" "}
                            a year.
                        </p>
                    )}

                    <TextLink href="/goals">Explore savings</TextLink>
                </footer>
            </SectionContent>
        </Section>
    );
};

/** Keeps unavailable or paused contributions identifiable in the compact list. */
const SavingsGoalRow = ({
    plan,
    allocation,
}: {
    plan: AllocationPlan;
    allocation: ResolvedAllocation;
}): JSX.Element => {
    const Icon = PRESET_ICONS[allocation.preset];
    const status = allocation.enabled
        ? (allocation.issue ??
          (allocation.goalRemaining === 0 ? "Goal reached" : null))
        : "Paused";

    return (
        <li className="grid min-h-9 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 py-0.5 text-sm">
            <div className="flex min-w-0 items-start gap-2 py-1">
                <Icon
                    aria-hidden="true"
                    className="mt-px size-4 shrink-0 text-kumo-subtle"
                />

                <div className="min-w-0 wrap-anywhere">
                    <span>{allocation.name}</span>

                    {status && (
                        <p className="mt-0.5 text-xs leading-4 text-kumo-subtle">
                            {status}
                        </p>
                    )}
                </div>
            </div>

            <span className="text-right tabular-nums">
                {allocation.monthlyAmount === null ? (
                    <span className="text-xs text-kumo-subtle">
                        Needs review
                    </span>
                ) : (
                    <>
                        {money(
                            allocation.monthlyAmount,
                            allocation.currency ?? plan.currency,
                        )}
                        <span className="sr-only"> per month</span>
                    </>
                )}
            </span>

            <AllocationDialog
                plan={plan}
                allocation={allocation}
                trigger={
                    <Button
                        variant="ghost"
                        size="sm"
                        shape="square"
                        aria-label={`Edit ${allocation.name} allocation`}
                        className="text-kumo-subtle"
                        icon={IconPencil}
                    />
                }
            />
        </li>
    );
};
