"use client";
import {
    type AllocationPlan,
    SAVINGS_PRESETS,
    type SavingsAllocation,
} from "@repo/database/budget/allocation-types";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    IconArchive,
    IconPencil,
    IconPlus,
    IconTarget,
} from "@tabler/icons-react";
import { useState } from "react";
import { useBudgetPlanCommand } from "@/lib/wealth/budget-plan";
import { money } from "@/lib/wealth/format";
import {
    EntryDialog,
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    ListSelectField,
    MoneyField,
} from "./form";
import { ToneBadge } from "./wealth-visuals";
import { Section, TextLink } from "./workspace";

export function AllocationDialog({
    plan,
    allocation,
    preset = "custom",
    goalId,
    compact = false,
}: {
    plan: AllocationPlan;
    allocation?: SavingsAllocation;
    preset?: SavingsAllocation["preset"];
    goalId?: string;
    compact?: boolean;
}) {
    const save = useBudgetPlanCommand();
    const startingMode =
        allocation?.mode ?? (preset === "cash_savings" ? "remainder" : "fixed");
    const [mode, setMode] = useState<SavingsAllocation["mode"]>(startingMode);
    const selectedGoal = plan.goals.find((g) => g.id === goalId);
    const defaultName =
        allocation?.name ??
        selectedGoal?.name ??
        (preset === "custom" ? "" : SAVINGS_PRESETS[preset]);
    const accounts = plan.accounts.filter((a) => a.currency === "AUD");
    const goals = plan.goals.filter(
        (g) =>
            g.currency === "AUD" &&
            !plan.allocations.some(
                (a) => a.goalId === g.id && a.id !== allocation?.id,
            ),
    );
    const allocatedGoal = allocation?.goalId ?? goalId ?? "";
    return (
        <EntryDialog
            title={
                allocation
                    ? "Edit savings allocation"
                    : preset === "custom"
                      ? "Add savings allocation"
                      : `Set up ${SAVINGS_PRESETS[preset].toLowerCase()}`
            }
            onOpen={() => setMode(startingMode)}
            trigger={
                allocation ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${allocation.name} allocation`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : (
                    <Button
                        variant={preset === "custom" ? "secondary" : "ghost"}
                        size={compact ? "sm" : "base"}
                        icon={<IconPlus className="size-4" />}
                    >
                        {goalId
                            ? "Plan contributions"
                            : preset === "custom"
                              ? "Add allocation"
                              : SAVINGS_PRESETS[preset]}
                    </Button>
                )
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "allocation.save",
                    requestId,
                    allocation: {
                        id: allocation?.id ?? requestId,
                        name: fieldText(form, "name"),
                        preset: allocation?.preset ?? preset,
                        mode,
                        amount:
                            mode === "remainder"
                                ? 0
                                : fieldNumber(form, "amount"),
                        accountId: fieldText(form, "accountId") || null,
                        goalId: fieldText(form, "goalId") || null,
                        enabled: fieldText(form, "enabled") !== "paused",
                    },
                })
            }
        >
            <Field
                name="name"
                label="Allocation name"
                required
                maxLength={160}
                defaultValue={defaultName}
                placeholder="What you’re saving for"
            />
            <FormGrid>
                <ListSelectField
                    label="How much to set aside"
                    value={mode}
                    onValueChange={(v) =>
                        setMode(v as SavingsAllocation["mode"])
                    }
                    items={[
                        { value: "fixed", label: "Fixed monthly amount" },
                        { value: "percent", label: "Percentage of income" },
                        { value: "remainder", label: "Remaining income" },
                    ]}
                />
                {mode === "remainder" ? (
                    <p className="self-center text-kumo-subtle text-sm leading-6">
                        Receives income left after planned costs and other
                        savings allocations. Only one allocation can use the
                        remainder.
                    </p>
                ) : mode === "fixed" ? (
                    <MoneyField
                        key="fixed"
                        name="amount"
                        label="Monthly saving"
                        min="0"
                        defaultValue={
                            allocation?.mode === mode ? allocation.amount : 0
                        }
                    />
                ) : (
                    <Field
                        key="percent"
                        type="number"
                        name="amount"
                        label="Share of income (%)"
                        min="0"
                        max="100"
                        step="0.01"
                        required
                        defaultValue={
                            allocation?.mode === mode ? allocation.amount : 10
                        }
                    />
                )}
            </FormGrid>
            <ListSelectField
                name="accountId"
                label="Savings destination"
                defaultValue={allocation?.accountId ?? ""}
                items={[
                    { value: "", label: "Choose an account later" },
                    ...accounts.map((a) => ({ value: a.id, label: a.name })),
                    ...(allocation?.accountId &&
                    !accounts.some((a) => a.id === allocation.accountId)
                        ? [
                              {
                                  value: allocation.accountId,
                                  label: "Unavailable account — choose another",
                                  disabled: true,
                              },
                          ]
                        : []),
                ]}
            />
            <FormGrid>
                <ListSelectField
                    name="goalId"
                    label="Linked savings goal (optional)"
                    defaultValue={allocatedGoal}
                    items={[
                        { value: "", label: "No linked goal" },
                        ...goals.map((g) => ({ value: g.id, label: g.name })),
                        ...(allocatedGoal &&
                        !goals.some((g) => g.id === allocatedGoal)
                            ? [
                                  {
                                      value: allocatedGoal,
                                      label: "Unavailable goal — choose another",
                                      disabled: true,
                                  },
                              ]
                            : []),
                    ]}
                    hint="The plan caps contributions at the recorded amount still needed. It pauses when the target is reached."
                />
                <ListSelectField
                    name="enabled"
                    label="Contribution status"
                    defaultValue={
                        allocation?.enabled === false ? "paused" : "active"
                    }
                    items={[
                        { value: "active", label: "Active" },
                        { value: "paused", label: "Paused" },
                    ]}
                />
            </FormGrid>
            <p className="text-kumo-subtle text-sm leading-6">
                Allocations plan future transfers in AUD. They do not move money
                or change a goal’s recorded savings.{" "}
                <TextLink href="/goals">Manage your goals</TextLink>.
            </p>
        </EntryDialog>
    );
}
export function BudgetSavings({ plan }: { plan: AllocationPlan }) {
    const save = useBudgetPlanCommand();
    const suggestions = (
        Object.keys(SAVINGS_PRESETS) as SavingsAllocation["preset"][]
    ).filter(
        (preset) =>
            preset !== "custom" &&
            !plan.allocations.some((a) => a.preset === preset),
    );
    return (
        <Section
            title="Give your savings a job"
            description="Reserve money for the things you’re working towards."
            actions={<AllocationDialog plan={plan} />}
            help="Savings allocations reduce left to allocate, but are not spending. They appear in your payday transfer plan. Multiple goals can use one account without each claiming its entire balance."
        >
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
                                <p className="mt-1 text-kumo-subtle text-sm">
                                    {plan.accounts.find(
                                        (a) => a.id === allocation.accountId,
                                    )?.name ?? "Choose a savings account"}
                                    {allocation.goalName
                                        ? ` · ${allocation.goalName}`
                                        : ""}
                                </p>
                                {allocation.issue && (
                                    <p className="mt-1 text-amber-700 text-sm dark:text-amber-300">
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
                                        : money(allocation.monthlyAmount)}
                                </p>
                                <p className="mt-1 text-kumo-subtle text-xs">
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
                                        This removes the planned contribution.
                                        Your goal, account balance and recorded
                                        savings stay as they are.
                                    </p>
                                </EntryDialog>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            {suggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 text-kumo-subtle text-sm">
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
        </Section>
    );
}
