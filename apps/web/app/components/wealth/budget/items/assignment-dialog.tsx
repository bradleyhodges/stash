"use client";

import { Button } from "@repo/design-system/components/button";
import type {
    AllocationPlan,
    RoutedEntry,
} from "@repo/shared/budget/allocation-types";
import { IconAdjustments } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { budgetCategoryNames } from "@/lib/wealth/budget-categories";
import { useBudgetPlanCommand } from "@/lib/wealth/budget-plan";
import { AccountSelectField } from "../../forms/account-select-field";
import { EntryDialog } from "../../forms/entry-dialog";
import { Field } from "../../forms/field";
import { FormGrid } from "../../forms/form-layout";
import { ListSelectField } from "../../forms/select-field";
import { fieldText } from "../../forms/values";
import { TextLink } from "../../shared/text-link";

/**
 * Edits a budget entry's category and assigns a compatible account or income source.
 *
 * @param props - The entry being assigned and its current plan.
 */
export const BudgetAssignmentDialog = ({
    entry,
    plan,
}: {
    entry: RoutedEntry;
    plan: AllocationPlan;
}): JSX.Element => {
    const save = useBudgetPlanCommand();
    const [category, setCategory] = useState(entry.category);
    const sourceAccount =
        entry.source === "employment" || entry.source === "rental";
    const available = plan.accounts.filter(
        (a) => a.currency === entry.currency,
    );
    const missingAccount =
        entry.accountId && !available.some((a) => a.id === entry.accountId);
    const incomes = plan.entries.filter(
        (e) =>
            e.active &&
            e.direction === "income" &&
            e.currency === entry.currency,
    );

    return (
        <EntryDialog
            title={`Organise ${entry.name}`}
            onOpen={() => setCategory(entry.category)}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Category and account for ${entry.name}`}
                    icon={<IconAdjustments className="size-4" />}
                />
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "assignment.save",
                    requestId,
                    assignment: {
                        sourceKey: entry.id,
                        category,
                        merchant: fieldText(form, "merchant"),
                        accountId: sourceAccount
                            ? null
                            : fieldText(form, "accountId") || null,
                        fundingSourceKey:
                            entry.direction === "expense"
                                ? fieldText(form, "fundingSourceKey") || null
                                : null,
                    },
                })
            }
        >
            <FormGrid>
                <ListSelectField
                    label="Category"
                    value={category}
                    onValueChange={(value) =>
                        setCategory(value ?? "Uncategorised")
                    }
                    items={budgetCategoryNames(plan).map((value) => ({
                        value,
                        label: value,
                    }))}
                />

                <Field
                    name="merchant"
                    label="Merchant or payee (optional)"
                    defaultValue={entry.merchant}
                    maxLength={160}
                    placeholder="Who this payment is for"
                />
            </FormGrid>

            {sourceAccount ? (
                <p className="text-sm text-kumo-subtle">
                    The receiving account comes from this source's{" "}
                    <TextLink href={entry.href}>Income settings</TextLink>.
                </p>
            ) : (
                <AccountSelectField
                    accounts={available}
                    name="accountId"
                    label={
                        entry.direction === "income"
                            ? "Income arrives in"
                            : "Paid from account"
                    }
                    defaultValue={entry.accountId ?? null}
                    items={[
                        { value: null, label: "Choose an account later" },
                        ...available.map((a) => ({
                            value: a.id,
                            label: a.name,
                        })),
                        ...(missingAccount
                            ? [
                                  {
                                      value: entry.accountId ?? "",
                                      label: "Unavailable account — choose another",
                                      disabled: true,
                                  },
                              ]
                            : []),
                    ]}
                    help="Choose the account that pays the expense. For a loan, this is the account funding the repayment, not necessarily the loan account used to track its balance."
                />
            )}

            {entry.direction === "expense" && (
                <ListSelectField
                    name="fundingSourceKey"
                    label="Funded by"
                    defaultValue={entry.fundingSourceKey ?? null}
                    items={[
                        { value: null, label: "Share across all income" },
                        ...incomes.map((e) => ({ value: e.id, label: e.name })),
                        ...(entry.fundingSourceKey &&
                        !incomes.some((e) => e.id === entry.fundingSourceKey)
                            ? [
                                  {
                                      value: entry.fundingSourceKey,
                                      label: "Unavailable income — choose another",
                                      disabled: true,
                                  },
                              ]
                            : []),
                    ]}
                    hint="Shared costs are split in proportion to your monthly income. Choose a source to cover this item entirely from that pay."
                />
            )}
        </EntryDialog>
    );
};
