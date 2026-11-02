"use client";

import {
    type AllocationPlan,
    SAVINGS_PRESETS,
    type SavingsAllocation,
} from "@repo/database/budget/allocation-types";
import { createPublicId } from "@repo/database/records/identifiers";
import { recordHref } from "@repo/database/records/links";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPencil, IconPlus } from "@tabler/icons-react";
import { useRef, useState } from "react";

import { useBudgetPlanCommand } from "@/lib/wealth/budget-plan";

import { AccountSelectField } from "../forms/account-select-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { ListSelectField } from "../forms/select-field";
import { fieldNumber, fieldText } from "../forms/values";
import { TextLink } from "../shared/text-link";

export function AllocationDialog({
    plan,
    allocation,
    preset = "custom",
    goalId,
    compact = false,
    ...control
}: {
    plan: AllocationPlan;
    allocation?: SavingsAllocation;
    preset?: SavingsAllocation["preset"];
    goalId?: string;
    compact?: boolean;
} & EntryDialogControl) {
    const save = useBudgetPlanCommand();
    const draftId = useRef("");
    const startingMode =
        allocation?.mode ?? (preset === "cash_savings" ? "remainder" : "fixed");
    const [mode, setMode] = useState<SavingsAllocation["mode"]>(startingMode);
    const [currency, setCurrency] = useState(
        allocation ? (allocation.currency ?? "AUD") : plan.currency,
    );
    const selectedGoal = plan.goals.find((g) => g.id === goalId);
    const defaultName =
        allocation?.name ??
        selectedGoal?.name ??
        (preset === "custom" ? "" : SAVINGS_PRESETS[preset]);
    const accounts = plan.accounts.filter((a) => a.currency === currency);
    const goals = plan.goals.filter(
        (g) =>
            g.currency === currency &&
            !plan.allocations.some(
                (a) => a.goalId === g.id && a.id !== allocation?.id,
            ),
    );
    const allocatedGoal = allocation?.goalId ?? goalId ?? null;

    return (
        <EntryDialog
            url={
                allocation
                    ? recordHref("allocation", allocation.id)
                    : preset === "custom" && !goalId
                      ? recordHref("allocation", "new")
                      : false
            }
            returnUrl={"/budget#overview"}
            {...control}
            title={
                allocation
                    ? "Edit savings allocation"
                    : preset === "custom"
                      ? "Add savings allocation"
                      : `Set up ${SAVINGS_PRESETS[preset].toLowerCase()}`
            }
            onOpen={() => {
                setMode(startingMode);
                // Pin the record currency until this form closes, even if reports refresh.
                setCurrency(
                    allocation ? (allocation.currency ?? "AUD") : plan.currency,
                );
                draftId.current =
                    allocation?.id ?? createPublicId("allocation");
            }}
            trigger={allocationTrigger(allocation, preset, goalId, compact)}
            onSubmit={(form, requestId) =>
                save({
                    action: "allocation.save",
                    requestId,
                    allocation: {
                        id: allocation?.id ?? draftId.current,
                        currency: fieldText(form, "currency"),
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
            <AllocationFields
                currency={currency}
                allocation={allocation}
                mode={mode}
                setMode={setMode}
                defaultName={defaultName}
                accounts={accounts}
                goals={goals}
                allocatedGoal={allocatedGoal}
            />
        </EntryDialog>
    );
}

function AllocationFields({
    currency,
    allocation,
    mode,
    setMode,
    defaultName,
    accounts,
    goals,
    allocatedGoal,
}: {
    currency: string;
    allocation?: SavingsAllocation;
    mode: SavingsAllocation["mode"];
    setMode: (mode: SavingsAllocation["mode"]) => void;
    defaultName: string;
    accounts: AllocationPlan["accounts"];
    goals: AllocationPlan["goals"];
    allocatedGoal: string | null;
}) {
    return (
        <>
            <input type="hidden" name="currency" value={currency} />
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
                    <p className="self-center text-sm leading-6 text-kumo-subtle">
                        Receives income left after planned costs and other
                        savings allocations. Only one allocation can use the
                        remainder.
                    </p>
                ) : mode === "fixed" ? (
                    <MoneyField
                        key="fixed"
                        name="amount"
                        label="Monthly saving"
                        currency={currency}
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
            <AccountSelectField
                accounts={accounts}
                name="accountId"
                label="Savings destination"
                defaultValue={allocation?.accountId ?? null}
                items={[
                    { value: null, label: "Choose an account later" },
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
                        { value: null, label: "No linked goal" },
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
            <p className="text-sm leading-6 text-kumo-subtle">
                Allocations plan future transfers in {currency}. They do not
                move money or change a goal’s recorded savings.{" "}
                <TextLink href="/goals">Manage your goals</TextLink>.
            </p>
        </>
    );
}

function allocationTrigger(
    allocation: SavingsAllocation | undefined,
    preset: SavingsAllocation["preset"],
    goalId: string | undefined,
    compact: boolean,
) {
    return allocation ? (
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
    );
}
