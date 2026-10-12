"use client";
import { recordHref } from "@repo/database/records/links";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconArchive, IconPencil } from "@tabler/icons-react";
import { useWealthCommand } from "@/lib/wealth/client";
import { money } from "@/lib/wealth/format";
import type { Budget, Frequency } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { RecurringAmount } from "../forms/recurring-amount";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";

export function BudgetDialog({
    budget,
    direction = "expense",
    ...control
}: {
    budget?: Budget;
    direction?: Budget["direction"];
} & EntryDialogControl) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            url={recordHref("budget", budget?.id ?? "new")}
            returnUrl={"/budget#items"}
            {...control}
            title={budget ? "Edit budget item" : "Add budget item"}
            description="Employment, rental income and loan repayments are already included automatically. Add everyday spending, bills and other income here."
            trigger={
                budget ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${budget.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const input = {
                    name: fieldText(form, "name"),
                    direction: fieldText(
                        form,
                        "direction",
                    ) as Budget["direction"],
                    amount: fieldNumber(form, "amount"),
                    currency: fieldText(form, "currency"),
                    frequency: fieldText(form, "frequency") as Frequency,
                    nextDue: fieldText(form, "nextDue"),
                };
                return save(
                    budget
                        ? {
                              action: "budget.update",
                              id: budget.id,
                              budget: input,
                              requestId,
                          }
                        : { action: "budget.create", budget: input, requestId },
                );
            }}
        >
            <Field
                name="name"
                label="Name"
                maxLength={160}
                defaultValue={budget?.name}
                placeholder="e.g. Electricity"
                required
            />
            <FormGrid>
                <SelectField
                    name="direction"
                    label="Type"
                    defaultValue={budget?.direction ?? direction}
                >
                    <option value="expense">Expense</option>
                    <option value="income">Other income</option>
                </SelectField>
                <RecurringAmount
                    name="amount"
                    label="Amount"
                    frequency={budget?.frequency}
                    defaultValue={budget?.amount}
                    min="0.01"
                />
            </FormGrid>
            <FormGrid>
                <CurrencyField value={budget?.currency} />
                <Field
                    name="nextDue"
                    label="Next due date"
                    type="date"
                    defaultValue={budget?.nextDue ?? today()}
                    required
                />
            </FormGrid>
        </EntryDialog>
    );
}

export function ArchiveBudget({ budget }: { budget: Budget }) {
    const save = useWealthCommand();
    return (
        <EntryDialog
            title={`Archive ${budget.name}`}
            description="This removes future planned occurrences from the calendar. Past bank transactions are unchanged."
            submitLabel="Archive item"
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Archive ${budget.name}`}
                    icon={<IconArchive className="size-4" />}
                />
            }
            onSubmit={(_, requestId) =>
                save({ action: "budget.archive", id: budget.id, requestId })
            }
        >
            <p className="text-sm">
                {money(budget.amount, budget.currency)} / {budget.frequency}
            </p>
        </EntryDialog>
    );
}
