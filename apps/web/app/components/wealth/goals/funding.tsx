import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import type { Goal } from "@repo/shared/wealth/types";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { AllocationDialog } from "../budget/allocation-dialog";
import { AccountLabel } from "../shared/account-label";

export const GoalFunding = ({
    goal,
    plan,
}: {
    goal: Goal;
    plan: AllocationPlan;
}): JSX.Element => {
    const allocation = plan.allocations.find((a) => a.goalId === goal.id);
    const account = plan.accounts.find((a) => a.id === allocation?.accountId);

    return (
        <div className="flex items-start justify-between gap-3 border-t border-kumo-line pt-4 text-sm">
            <div>
                <p className="font-medium">
                    {!allocation
                        ? "Plan a regular contribution"
                        : !allocation.enabled
                          ? "Contributions paused"
                          : allocation.monthlyAmount === null
                            ? "Contribution needs review"
                            : `${money(allocation.monthlyAmount, allocation.currency ?? "AUD")} planned each month`}
                </p>

                <p className="mt-1 leading-5 text-kumo-subtle">
                    {allocation ? (
                        <>
                            {account ? (
                                <AccountLabel
                                    name={account.name}
                                    logo={account.institutionLogo}
                                />
                            ) : (
                                "Choose a destination account"
                            )}{" "}
                            · included in Budget and payday transfers
                        </>
                    ) : (
                        "Link an allocation to include this goal in your payday plan."
                    )}
                </p>
            </div>

            <AllocationDialog
                plan={plan}
                allocation={allocation}
                goalId={goal.id}
                compact
            />
        </div>
    );
};
