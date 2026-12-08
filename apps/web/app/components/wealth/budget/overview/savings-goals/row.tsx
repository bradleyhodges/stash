import { Button } from "@repo/design-system/components/button";
import type {
    AllocationPlan,
    ResolvedAllocation,
} from "@repo/shared/budget/allocation-types";
import {
    IconPencil,
    IconPigMoney,
    IconPlane,
    IconShieldCheck,
    IconTarget,
    IconTrendingUp,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { AllocationDialog } from "../../allocation-dialog";

const PRESET_ICONS = {
    cash_savings: IconPigMoney,
    emergency_fund: IconShieldCheck,
    holiday: IconPlane,
    investments: IconTrendingUp,
    custom: IconTarget,
} satisfies Record<ResolvedAllocation["preset"], typeof IconTarget>;

/** Keeps unavailable or paused contributions identifiable in the compact list. */
export const SavingsGoalRow = ({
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
                    stroke={2.25}
                />

                <div className="min-w-0 wrap-anywhere">
                    <span className="text-sm font-medium">
                        {allocation.name}
                    </span>

                    {status && (
                        <p className="mt-0.5 text-xs leading-none text-kumo-subtle">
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
                        className="-my-2 -mr-0.5 size-9! min-h-0! text-kumo-subtle"
                        icon={IconPencil}
                    />
                }
            />
        </li>
    );
};
