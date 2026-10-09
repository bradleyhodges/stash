"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type {
    IncomeState,
    RentalIncome,
    RentalInput,
} from "@/lib/income/types";
import { CurrencyField, FrequencyField } from "../wealth/common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    FormSection,
    fieldNumber,
    fieldText,
    MoneyField,
    SelectField,
    today,
} from "../wealth/form";
import { MoreIncomeChoices } from "./choices";
import { AccountField, optionalText } from "./employment-form";

export function RentalForm({
    state: initialState,
    rental,
}: {
    state: IncomeState;
    rental?: RentalIncome;
}) {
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
            title={rental ? "Edit rental income" : "Add rental income"}
            description="Link expected rent to a property. Receipts are matched from your bank or Stripe cache using the rules you choose."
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
            <FormSection
                title="Rental agreement"
                description="Link this income to the property it belongs to."
            >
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
            <FormSection
                title="Rent schedule"
                description="Set the expected amount and when the next payment is due."
            >
                <FormGrid>
                    <MoneyField
                        name="amount"
                        label="Expected rent per cycle"
                        help="Enter rent for one payment cycle before Stripe fees. For example, $550 paid weekly is entered as 550 with Weekly selected. Payments are matched separately from this expected schedule."
                        defaultValue={rental?.amount}
                    />
                    <CurrencyField
                        value={rental?.currency}
                        hint="Use the property's currency. Income totals are kept separate by currency."
                    />
                </FormGrid>
                <FormGrid>
                    <FrequencyField value={rental?.frequency} />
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
