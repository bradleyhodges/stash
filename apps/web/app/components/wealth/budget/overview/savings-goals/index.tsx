import { Button } from "@repo/design-system/components/button";
import type { AllocationPlan } from "@repo/shared/budget/allocation-types";
import { IconPlus } from "@tabler/icons-react";
import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../../shared/section";
import { TextLink } from "../../../shared/text-link";
import { AllocationDialog } from "../../allocation-dialog";
import { SavingsGoalRow } from "./row";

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
                <SectionTitle className="text-[15px]! leading-none">
                    Savings goals
                </SectionTitle>

                <AllocationDialog
                    plan={plan}
                    trigger={
                        <Button
                            variant="secondary"
                            size="sm"
                            className="-my-2! -mr-1 h-7! min-h-0!"
                            icon={IconPlus}
                        >
                            Add goal
                        </Button>
                    }
                />
            </SectionHeader>

            <SectionContent className="space-y-0 p-0!">
                {plan.allocations.length ? (
                    <ul className="divide-y divide-kumo-hairline px-4 py-2 pr-3">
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

                <footer className="space-y-1.5 border-t border-kumo-line px-4 py-3 text-xs leading-5 text-kumo-subtle sm:px-4">
                    {surplus > 0 && (
                        <p>
                            If you save the unallocated{" "}
                            {money(surplus, plan.currency)} each month, you
                            could save an extra{" "}
                            <strong className="font-semibold text-kumo-default">
                                {money(surplus * 12, plan.currency)}
                            </strong>{" "}
                            a year!
                        </p>
                    )}

                    <TextLink href="/goals" className="text-xs font-medium">
                        Explore savings
                    </TextLink>
                </footer>
            </SectionContent>
        </Section>
    );
};
