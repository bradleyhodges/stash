"use client";

import { Button } from "@repo/design-system/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconPencil } from "@tabler/icons-react";
import type { JSX } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Goal } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { MoneyField } from "../forms/number-field";
import { fieldNumber, fieldText } from "../forms/values";

export const GoalDialog = ({
    goal,
    ...control
}: { goal?: Goal } & EntryDialogControl): JSX.Element => {
    const save = useWealthCommand();

    return (
        <EntryDialog
            url={recordHref("goal", goal?.id ?? "new")}
            returnUrl={"/goals"}
            {...control}
            title={goal ? "Update savings goal" : "Add savings goal"}
            trigger={
                goal ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${goal.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const input = {
                    name: fieldText(form, "name"),
                    currency: fieldText(form, "currency"),
                    targetAmount: fieldNumber(form, "targetAmount"),
                    savedAmount: fieldNumber(form, "savedAmount"),
                    targetDate: fieldText(form, "targetDate") || null,
                };

                return save(
                    goal
                        ? {
                              action: "goal.update",
                              id: goal.id,
                              goal: input,
                              requestId,
                          }
                        : { action: "goal.create", goal: input, requestId },
                );
            }}
        >
            <Field
                name="name"
                label="Goal name"
                defaultValue={goal?.name}
                maxLength={160}
                required
                placeholder="e.g. Emergency fund"
            />

            <FormGrid>
                <MoneyField
                    name="targetAmount"
                    label="Target amount"
                    defaultValue={goal?.targetAmount}
                    min="0.01"
                />

                <MoneyField
                    name="savedAmount"
                    label="Already set aside"
                    defaultValue={goal?.savedAmount ?? 0}
                    min="0"
                />
            </FormGrid>

            <FormGrid>
                <Field
                    name="targetDate"
                    label="Target date"
                    type="date"
                    defaultValue={goal?.targetDate ?? ""}
                />

                <CurrencyField value={goal?.currency} />
            </FormGrid>
        </EntryDialog>
    );
};
