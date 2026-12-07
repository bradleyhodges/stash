"use client";

import { Button } from "@repo/design-system/components/button";
import {
    type AllocationPlan,
    SAVINGS_PRESETS,
    type SavingsAllocation,
} from "@repo/shared/budget/allocation-types";
import { IconArchive, IconTarget } from "@tabler/icons-react";
import type { JSX, ReactNode } from "react";
import { useBudgetPlanCommand } from "@/lib/wealth/budget-plan";
import { money } from "@/lib/wealth/format";
import { EntryDialog } from "../forms/entry-dialog";
import { AccountLabel } from "../shared/account-label";
import { Section, SectionContent, SectionHeader } from "../shared/section";
import { ToneBadge } from "../shared/visuals";
import { AllocationDialog } from "./allocation-dialog";

export const BudgetSavings = ({
    plan,
    heading,
}: {
    plan: AllocationPlan;
    heading: ReactNode;
}): JSX.Element => {
    const save = useBudgetPlanCommand();
    const suggestions = (
        Object.keys(SAVINGS_PRESETS) as SavingsAllocation["preset"][]
    ).filter(
        (preset) =>
            preset !== "custom" &&
            !plan.allocations.some(
                (allocation) => allocation.preset === preset,
            ),
    );

    return (
        <Section>
            <SectionHeader>
                {heading}

                <AllocationDialog plan={plan} />
            </SectionHeader>

            <SectionContent>
                {plan.allocations.length > 0 && (
                    <div className="divide-y divide-kumo-line">
                        {plan.allocations.map((allocation) => (
                            <div
                                key={allocation.id}
                                className="flex flex-wrap items-center gap-3 py-4 first:pt-0"
                            >
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/10 text-teal-700 dark:text-teal-300">
                                    <IconTarget className="size-5" />
                                </span>

                                <div className="min-w-40 flex-1">
                                    <p className="font-medium">
                                        {allocation.name}{" "}
                                        {!allocation.enabled && (
                                            <ToneBadge>Paused</ToneBadge>
                                        )}
                                    </p>

                                    <p className="mt-1 text-sm text-kumo-subtle">
                                        {allocation.accountId ? (
                                            <AccountLabel
                                                name={
                                                    plan.accounts.find(
                                                        (account) =>
                                                            account.id ===
                                                            allocation.accountId,
                                                    )?.name ??
                                                    "Unavailable account"
                                                }
                                                logo={
                                                    plan.accounts.find(
                                                        (account) =>
                                                            account.id ===
                                                            allocation.accountId,
                                                    )?.institutionLogo
                                                }
                                            />
                                        ) : (
                                            "Choose a savings account"
                                        )}

                                        {allocation.goalName
                                            ? ` · ${allocation.goalName}`
                                            : ""}
                                    </p>

                                    {allocation.issue && (
                                        <p className="mt-1 text-sm text-amber-700 dark:text-amber-300">
                                            {allocation.issue}
                                        </p>
                                    )}

                                    {allocation.goalRemaining === 0 && (
                                        <p className="mt-1 text-sm text-teal-700 dark:text-teal-300">
                                            Goal reached · contributions paused
                                        </p>
                                    )}
                                </div>

                                <div className="text-right">
                                    <p className="font-semibold tabular-nums">
                                        {allocation.monthlyAmount === null
                                            ? "Needs review"
                                            : money(
                                                  allocation.monthlyAmount,
                                                  allocation.currency ?? "AUD",
                                              )}
                                    </p>

                                    <p className="mt-1 text-xs text-kumo-subtle">
                                        {allocation.mode === "remainder"
                                            ? "Remaining income"
                                            : allocation.mode === "percent"
                                              ? `${allocation.amount}% of income · monthly`
                                              : "per month"}
                                    </p>
                                </div>

                                <div className="flex">
                                    <AllocationDialog
                                        plan={plan}
                                        allocation={allocation}
                                    />

                                    <EntryDialog
                                        title={`Remove ${allocation.name} allocation`}
                                        submitLabel="Remove allocation"
                                        trigger={
                                            <Button
                                                variant="ghost"
                                                shape="square"
                                                aria-label={`Remove ${allocation.name} allocation`}
                                                icon={
                                                    <IconArchive className="size-4" />
                                                }
                                            />
                                        }
                                        onSubmit={(_, requestId) =>
                                            save({
                                                action: "allocation.archive",
                                                id: allocation.id,
                                                requestId,
                                            })
                                        }
                                    >
                                        <p className="text-sm">
                                            This removes the planned
                                            contribution. Your goal, account
                                            balance and recorded savings stay as
                                            they are.
                                        </p>
                                    </EntryDialog>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="mr-1 text-sm text-kumo-subtle">
                            Start with
                        </span>

                        {suggestions.map((preset) => (
                            <AllocationDialog
                                key={preset}
                                plan={plan}
                                preset={preset}
                                compact
                            />
                        ))}
                    </div>
                )}
            </SectionContent>
        </Section>
    );
};
