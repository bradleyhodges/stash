"use client";

import { Button } from "@repo/design-system/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconPencil } from "@tabler/icons-react";
import type { JSX } from "react";
import { useState } from "react";
import { budgetDueDateForSave } from "@/lib/wealth/budget-editor";
import { useBudgetPlan } from "@/lib/wealth/budget-plan";
import { useWealthCommand } from "@/lib/wealth/client";
import type { Budget, Frequency } from "@/lib/wealth/types";
import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { RecurringAmount } from "../forms/recurring-amount";
import { SelectField } from "../forms/select-field";
import { fieldNumber, fieldText, today } from "../forms/values";
import { LoadState } from "../shared/load-state";
import { BudgetCalendarOptions } from "./calendar-options";

/**
 * Edits a budget record while preserving the calendar and reminder settings already saved
 * with it.
 *
 * @param props - The existing budget record, direction and shared dialog controls.
 */
export const BudgetDialog = ({
    budget,
    direction = "expense",
    ...control
}: {
    budget?: Budget;
    direction?: Budget["direction"];
} & EntryDialogControl): JSX.Element => {
    const save = useWealthCommand();
    const plan = useBudgetPlan();
    const entry = plan.data?.entries.find(
        (row) => row.source === "budget" && row.sourceId === budget?.id,
    );
    const [calendarDraft, setCalendarDraft] = useState<boolean>();
    const [remindersDraft, setRemindersDraft] = useState<boolean>();
    const [dueDateDraft, setDueDateDraft] = useState<string>();
    const showInBillsCalendar =
        calendarDraft ?? entry?.showInBillsCalendar ?? true;
    const notifyUpcomingPayments =
        remindersDraft ?? entry?.notifyUpcomingPayments ?? false;

    return (
        <EntryDialog
            url={recordHref("budget", budget?.id ?? "new")}
            returnUrl={"/budget#items"}
            {...control}
            onOpen={() => {
                setCalendarDraft(undefined);
                setRemindersDraft(undefined);
                setDueDateDraft(undefined);
            }}
            submitDisabled={Boolean(budget && !plan.data)}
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
                const frequency = fieldText(form, "frequency") as Frequency;
                const nextDue = budgetDueDateForSave(
                    { frequency, nextDue: fieldText(form, "nextDue") },
                    entry,
                );

                const input = {
                    name: fieldText(form, "name"),
                    direction: fieldText(
                        form,
                        "direction",
                    ) as Budget["direction"],
                    amount: fieldNumber(form, "amount"),
                    currency: fieldText(form, "currency"),
                    frequency,
                    nextDue,
                    additionalDates: fieldText(form, "additionalDates")
                        .split(/[\s,]+/)
                        .filter(Boolean),
                    excludedDates: fieldText(form, "excludedDates")
                        .split(/[\s,]+/)
                        .filter(Boolean),
                    showInBillsCalendar,
                    notifyUpcomingPayments,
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
            {budget && !plan.data && (
                <LoadState
                    label="Loading budget details…"
                    error={plan.error}
                    retry={() => void plan.refetch()}
                >
                    <p className="text-sm">Budget details</p>
                </LoadState>
            )}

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
                    value={
                        dueDateDraft ??
                        entry?.budget?.nextDue ??
                        budget?.nextDue ??
                        today()
                    }
                    onValueChange={setDueDateDraft}
                    required
                />
            </FormGrid>

            <Field
                name="additionalDates"
                label="Additional payment dates"
                placeholder="YYYY-MM-DD, YYYY-MM-DD"
                defaultValue={budget?.additionalDates?.join(", ")}
            />

            <Field
                name="excludedDates"
                label="Skipped payment dates"
                placeholder="YYYY-MM-DD, YYYY-MM-DD"
                defaultValue={budget?.excludedDates?.join(", ")}
            />

            <BudgetCalendarOptions
                showInBillsCalendar={showInBillsCalendar}
                notifyUpcomingPayments={notifyUpcomingPayments}
                onShowInBillsCalendarChange={setCalendarDraft}
                onNotifyUpcomingPaymentsChange={setRemindersDraft}
            />
        </EntryDialog>
    );
};
