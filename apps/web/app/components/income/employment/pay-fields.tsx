"use client";

import { SelectSeparator } from "@repo/design-system/components/select";
import type { ReactElement } from "react";
import { useState } from "react";
import type { useIncomeChoices } from "@/lib/income/client";
import type { Employment, PayFrequency } from "@/lib/income/types";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { MoneyField, NumberField } from "../../wealth/forms/number-field";
import { OptionalFields } from "../../wealth/forms/optional-fields";
import { ListSelectField, SelectField } from "../../wealth/forms/select-field";
import { AccountField } from "../shared/account-field";
import { MoreIncomeChoices } from "../shared/choices";
import { payFrequencies } from "../shared/pay-frequency";

/** Presents payroll amounts and scheduling controls for the selected pay cadence. */
export const PayFields = ({
    employment,
    choices,
}: {
    employment?: Employment;
    choices: ReturnType<typeof useIncomeChoices>;
}): ReactElement => {
    const state = choices.state;
    const [payFrequency, setPayFrequency] = useState<PayFrequency>(
        employment?.payFrequency ?? "2w",
    );

    return (
        <>
            <FormGrid>
                <MoneyField
                    name="annualSalary"
                    label="Annual salary before tax"
                    allowCents={false}
                    required
                    defaultValue={employment?.annualSalary ?? ""}
                    help="Enter the annual base salary from your contract, before tax. Exclude employer superannuation and bonus payments, which have their own tabs."
                    className="normal-nums"
                />

                <MoneyField
                    name="netPay"
                    label="Take-home pay"
                    forcedPrecision={2}
                    allowCents={true}
                    required={false}
                    defaultValue={employment?.netPay ?? ""}
                    help="Use the net amount on a normal payslip for the selected pay cycle. Leave this blank if you are unsure."
                    className="normal-nums"
                >
                    <ListSelectField
                        name="payFrequency"
                        label="Pay cycle"
                        showLabel={false}
                        value={payFrequency}
                        items={Object.entries(payFrequencies).map(
                            ([value, label]) => ({ label, value }),
                        )}
                        onValueChange={(value) =>
                            setPayFrequency(value as PayFrequency)
                        }
                        className="w-fit rounded-s-none text-muted-foreground shadow-none hover:text-foreground"
                    />
                </MoneyField>
            </FormGrid>

            <FormGrid>
                <Field
                    name="nextPayDate"
                    label="Next pay date"
                    type="date"
                    defaultValue={employment?.nextPayDate ?? ""}
                    aria-describedby="pay-fields-hint"
                    required
                />

                <SelectField
                    name="payDayOfWeek"
                    label="Pay weekday"
                    defaultValue={employment?.payDayOfWeek ?? ""}
                    required={false}
                >
                    <option value="">Not set</option>

                    <SelectSeparator />

                    {[
                        "Monday",
                        "Tuesday",
                        "Wednesday",
                        "Thursday",
                        "Friday",
                        "Saturday",
                        "Sunday",
                    ].map((day, i) => (
                        <option key={day} value={i}>
                            {day}
                        </option>
                    ))}
                </SelectField>
            </FormGrid>

            <p
                id="pay-fields-hint"
                className="-mt-3 text-sm leading-5 text-kumo-subtle"
            >
                Anchors your pay cycle in the bills calendar. For twice-monthly
                pay, set both pay days under Additional details. Take-home pay
                automatically flows into Budget.
            </p>

            <AccountField state={state} value={employment?.linkedAccountId} />

            <MoreIncomeChoices choices={choices} />

            {!["w", "2w", "4w"].includes(payFrequency) && (
                <OptionalFields title="Additional details" className="-mx-3">
                    <FormGrid>
                        <NumberField
                            name="payDayOfMonth"
                            label="Pay day of month"
                            min="1"
                            max="31"
                            decimals={0}
                            defaultValue={employment?.payDayOfMonth ?? ""}
                            required={payFrequency === "x2m"}
                            disabled={["w", "2w", "4w"].includes(payFrequency)}
                        />

                        <NumberField
                            name="secondPayDayOfMonth"
                            label="Second monthly pay day"
                            min="1"
                            max="31"
                            decimals={0}
                            defaultValue={employment?.secondPayDayOfMonth ?? ""}
                            required={payFrequency === "x2m"}
                            hint="For twice-monthly pay, such as the 15th and 30th."
                            disabled={payFrequency !== "x2m"}
                        />
                    </FormGrid>
                </OptionalFields>
            )}
        </>
    );
};
