"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconBuildingEstate, IconPlus } from "@tabler/icons-react";
import type { ReactElement } from "react";
import { useState } from "react";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type { IncomeState, RentalIncome } from "@/lib/income/types";
import { CurrencyField } from "../../wealth/forms/currency-field";
import {
    EntryDialog,
    type EntryDialogControl,
} from "../../wealth/forms/entry-dialog";
import { Field } from "../../wealth/forms/field";
import { FormGrid, FormSection } from "../../wealth/forms/form-layout";
import { RecurringAmount } from "../../wealth/forms/recurring-amount";
import { SelectField } from "../../wealth/forms/select-field";
import { today } from "../../wealth/forms/values";
import { ViewTabsList, ViewTabsPanel } from "../../wealth/shared/view-tabs";
import { AccountField } from "../shared/account-field";
import { MoreIncomeChoices } from "../shared/choices";
import { readRental, validateRental } from "./input";

/** Collects rental terms and payment tracking preferences for creating or editing an agreement. */
export const RentalForm = ({
    state: initialState,
    rental,
    ...control
}: {
    state: IncomeState;
    rental?: RentalIncome;
} & EntryDialogControl): ReactElement => {
    const choices = useIncomeChoices(initialState, "rental");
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
    const [section, setSection] = useState("agreement");

    return (
        <EntryDialog
            url={recordHref("rental", rental?.id ?? "new")}
            returnUrl={"/income#rental"}
            {...control}
            title={
                <span className="flex items-center gap-2">
                    <IconBuildingEstate
                        aria-hidden="true"
                        className="size-5 shrink-0 text-kumo-subtle"
                    />

                    <span className="truncate">
                        {rental ? `Edit ${rental.name}` : "Add rental income"}
                    </span>
                </span>
            }
            successMessage="Rental income saved"
            validate={validateRental}
            onOpen={() => setSection("agreement")}
            tabsConfig={{ value: section, onValueChange: setSection }}
            tabsList={
                <ViewTabsList
                    label="Rental details"
                    items={[
                        { value: "agreement", label: "Agreement" },
                        { value: "payments", label: "Rent & payments" },
                    ]}
                    triggerClassName="px-4 sm:px-6"
                />
            }
            fieldsetClassName="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6"
            trigger={
                rental ? (
                    <Button variant="ghost">Edit</Button>
                ) : (
                    <Button
                        variant="primary"
                        icon={<IconPlus className="size-4" />}
                        disabled={!state.properties.length}
                    >
                        Add rental income
                    </Button>
                )
            }
            onSubmit={async (form, requestId) => {
                const input = readRental(form);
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
            <ViewTabsPanel
                value="agreement"
                noWorkspaceStyles
                className="space-y-5"
            >
                <FormSection>
                    <Field
                        name="name"
                        label="Agreement name"
                        required
                        maxLength={160}
                        defaultValue={rental?.name}
                        placeholder="e.g. Subiaco apartment"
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
                            label="Agreement ends"
                            type="date"
                            defaultValue={rental?.endDate ?? ""}
                        />
                    </FormGrid>
                </FormSection>
            </ViewTabsPanel>

            <ViewTabsPanel
                value="payments"
                noWorkspaceStyles
                className="space-y-5"
            >
                <FormSection title="Rent schedule">
                    {rental?.paymentProvider && (
                        <p className="text-xs text-kumo-subtle">
                            Once the first tracked due date arrives, past rent
                            terms stay fixed. For a rent change, end this
                            agreement after its last due cycle and add a new
                            agreement. Unpaid rent on an ended agreement is
                            still tracked. Rules follow agreement dates; assign
                            late payments to the ended agreement they cover.
                            Overlapping advance payment windows need manual
                            attribution.
                        </p>
                    )}

                    <RecurringAmount
                        name="amount"
                        label="Rent"
                        frequency={rental?.frequency}
                        help="Enter the rent for one payment cycle, before any fees. Actual receipts are matched separately."
                        defaultValue={rental?.amount}
                    />

                    <FormGrid>
                        <Field
                            name="nextDue"
                            label="First tracked rent due"
                            type="date"
                            required
                            defaultValue={rental?.nextDue ?? today()}
                            hint="Rent is due from this date, then repeats at the saved frequency. Start with the first cycle you want checked."
                        />

                        <CurrencyField value={rental?.currency} />
                    </FormGrid>
                </FormSection>

                <FormSection
                    title="Receiving account"
                    description="Link the account that receives rent to help match incoming payments."
                >
                    <SelectField
                        name="paymentProvider"
                        label="Track payments from"
                        defaultValue={
                            rental ? (rental.paymentProvider ?? "") : "bank"
                        }
                        required
                        help="Choose one source so a Stripe payment and its bank payout are counted once. Use matching rules or assign received payments to this agreement."
                    >
                        <option value="" disabled>
                            Choose a payment source
                        </option>

                        <option value="bank">Bank transactions</option>

                        <option value="stripe">Stripe payments</option>
                    </SelectField>

                    <Field
                        name="paymentStartDate"
                        label="Include payments received from"
                        type="date"
                        defaultValue={rental?.paymentStartDate ?? ""}
                        hint="Leave blank to start on the first tracked due date. Set an earlier date to include rent paid in advance. Only include payments that cover the tracked rent cycles."
                    />

                    <AccountField
                        state={state}
                        value={rental?.linkedAccountId}
                    />
                </FormSection>
            </ViewTabsPanel>
        </EntryDialog>
    );
};
