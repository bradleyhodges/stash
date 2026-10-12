"use client";
import { recordHref } from "@repo/database/records/links";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type {
    IncomeState,
    RentalIncome,
    RentalInput,
} from "@/lib/income/types";
import { CurrencyField } from "../../wealth/forms/currency-field";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../wealth/forms/entry-dialog";
import { Field } from "../../wealth/forms/field";
import { FormGrid, FormSection } from "../../wealth/forms/form-layout";
import { RecurringAmount } from "../../wealth/forms/recurring-amount";
import { SelectField } from "../../wealth/forms/select-field";
import { fieldNumber, fieldText, today } from "../../wealth/forms/values";
import { AccountField } from "../shared/account-field";
import { MoreIncomeChoices } from "../shared/choices";
import { optionalText } from "../shared/values";

export function RentalForm({
    state: initialState,
    rental,
    ...control
}: {
    state: IncomeState;
    rental?: RentalIncome;
} & EntryDialogControl) {
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const properties =
        rental &&
        !state.properties.some((property) => property.id === rental.propertyId)
            ? [
                  {
                      id: rental.propertyId,
                      name: rental.propertyName,
                      currency: rental.currency,
                  },
                  ...state.properties,
              ]
            : state.properties;
    const save = useIncomeCommand();
    return (
        <EntryDialog
            url={recordHref("rental", rental?.id ?? "new")}
            returnUrl={"/income#rental"}
            {...control}
            title={rental ? "Edit rental income" : "Add rental income"}
            trigger={
                rental ? (
                    <Button variant="ghost">Edit</Button>
                ) : (
                    <Button
                        variant="secondary"
                        disabled={!state.properties.length}
                    >
                        Add rental income
                    </Button>
                )
            }
            onSubmit={async (form, requestId) => {
                const input: RentalInput = {
                    name: fieldText(form, "name"),
                    propertyId: fieldText(form, "propertyId"),
                    amount: fieldNumber(form, "amount"),
                    currency: fieldText(form, "currency"),
                    frequency: fieldText(
                        form,
                        "frequency",
                    ) as RentalInput["frequency"],
                    startDate: fieldText(form, "startDate"),
                    endDate: optionalText(form, "endDate"),
                    nextDue: fieldText(form, "nextDue"),
                    linkedAccountId: optionalText(form, "linkedAccountId"),
                };
                await save(
                    rental
                        ? {
                              action: "rental.update",
                              id: rental.id,
                              rental: input,
                              requestId,
                          }
                        : { action: "rental.create", rental: input, requestId },
                );
            }}
        >
            <FormSection title="Rental agreement">
                <Field
                    name="name"
                    label="Rental name"
                    required
                    maxLength={160}
                    defaultValue={rental?.name}
                    placeholder="e.g. Main residence tenancy"
                />
                <SelectField
                    name="propertyId"
                    label="Property"
                    required
                    defaultValue={rental?.propertyId ?? ""}
                >
                    <option value="" disabled>
                        Choose a property
                    </option>
                    {properties.map((property) => (
                        <option value={property.id} key={property.id}>
                            {property.name} · {property.currency}
                        </option>
                    ))}
                </SelectField>
            </FormSection>
            <FormSection title="Rent schedule">
                <FormGrid>
                    <RecurringAmount
                        name="amount"
                        label="Rent"
                        frequency={rental?.frequency}
                        help="Enter rent for one payment cycle before Stripe fees. For example, $550 paid weekly is entered as 550 with Weekly selected. Payments are matched separately from this expected schedule."
                        defaultValue={rental?.amount}
                    />
                    <CurrencyField value={rental?.currency} />
                </FormGrid>
                <FormGrid>
                    <Field
                        name="nextDue"
                        label="Next rent due"
                        type="date"
                        required
                        defaultValue={rental?.nextDue ?? today()}
                    />
                </FormGrid>
                <AccountField state={state} value={rental?.linkedAccountId} />
                <MoreIncomeChoices choices={choices} />
                <FormGrid>
                    <Field
                        name="startDate"
                        label="Agreement starts"
                        type="date"
                        required
                        defaultValue={rental?.startDate ?? today()}
                    />
                    <Field
                        name="endDate"
                        label="Agreement ends (optional)"
                        type="date"
                        defaultValue={rental?.endDate ?? ""}
                    />
                </FormGrid>
            </FormSection>
        </EntryDialog>
    );
}
