"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { useId } from "react";
import type { Employment } from "@/lib/income/types";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { MoneyField, NumberField } from "../../wealth/forms/number-field";
import { OptionalFields } from "../../wealth/forms/optional-fields";
import { SelectField } from "../../wealth/forms/select-field";

export function AdditionalFields({
    employment,
    employer,
}: {
    employment?: Employment;
    employer?: Employment["employer"];
}) {
    const checkboxId = useId();

    return (
        <OptionalFields title="Additional details">
            <FormGrid>
                <SelectField
                    name="payDayOfWeek"
                    label="Pay weekday"
                    defaultValue={employment?.payDayOfWeek ?? ""}
                >
                    <option value="">Not set</option>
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
                <NumberField
                    name="payDayOfMonth"
                    label="Pay day of month"
                    min="1"
                    max="31"
                    decimals={0}
                    defaultValue={employment?.payDayOfMonth ?? ""}
                />
            </FormGrid>
            <NumberField
                name="secondPayDayOfMonth"
                label="Second monthly pay day"
                min="1"
                max="31"
                decimals={0}
                defaultValue={employment?.secondPayDayOfMonth ?? ""}
                hint="For twice-monthly pay, such as the 15th and 30th."
            />
            <FormGrid>
                <MoneyField
                    name="annualBonusAmount"
                    label="Bonus amount"
                    required={false}
                    defaultValue={employment?.annualBonusAmount ?? ""}
                />
                <SelectField
                    name="bonusFrequency"
                    label="Bonus frequency"
                    defaultValue={employment?.bonusFrequency ?? ""}
                >
                    <option value="">Not set</option>
                    {Object.entries({
                        annum: "Annually",
                        month: "Monthly",
                        fortnight: "Fortnightly",
                        week: "Weekly",
                        day: "Daily",
                        percent: "Percentage",
                    }).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </SelectField>
            </FormGrid>
            <FormGrid>
                <NumberField
                    name="annualBonusPercent"
                    label="Bonus (%)"
                    suffix="%"
                    min="0"
                    max="100"
                    defaultValue={employment?.annualBonusPercent ?? ""}
                />
                <NumberField
                    name="superPercent"
                    label="Employer super (%)"
                    suffix="%"
                    min="0"
                    max="100"
                    defaultValue={
                        employment ? (employment.superPercent ?? "") : 12
                    }
                />
            </FormGrid>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="claimTaxFreeThreshold"
                    defaultChecked={employment?.claimTaxFreeThreshold ?? true}
                />
                Claim the tax-free threshold with this employer
            </label>
            <FormGrid>
                <Field
                    name="abn"
                    label="Employer ABN"
                    maxLength={20}
                    defaultValue={employer?.abn ?? ""}
                />
                <Field
                    name="domain"
                    label="Employer website domain"
                    maxLength={253}
                    placeholder="example.com.au"
                    defaultValue={employer?.domain ?? ""}
                />
            </FormGrid>
            <FormGrid>
                <Field
                    name="resignDate"
                    label="Resignation date"
                    type="date"
                    defaultValue={employment?.resignDate ?? ""}
                />
                <Field
                    name="endDate"
                    label="Employment end date"
                    type="date"
                    defaultValue={employment?.endDate ?? ""}
                />
            </FormGrid>
        </OptionalFields>
    );
}
