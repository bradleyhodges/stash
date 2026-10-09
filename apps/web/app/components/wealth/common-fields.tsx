"use client";

import type { ComponentProps } from "react";
import type { Frequency, Liability, LiabilityInput } from "@/lib/wealth/types";
import {
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    ListSelectField,
    MoneyField,
    NumberField,
    SelectField,
} from "./form";

export const FREQUENCIES: { value: Frequency; label: string }[] = [
    { value: "week", label: "Weekly" },
    { value: "fortnight", label: "Fortnightly" },
    { value: "month", label: "Monthly" },
    { value: "quarter", label: "Quarterly" },
    { value: "year", label: "Yearly" },
];

export function FrequencyField({ value = "month" }: { value?: Frequency }) {
    return (
        <SelectField name="frequency" label="Frequency" defaultValue={value}>
            {FREQUENCIES.map((item) => (
                <option key={item.value} value={item.value}>
                    {item.label}
                </option>
            ))}
        </SelectField>
    );
}

/** Keep the payment amount and its period together while preserving both form values. */
export function RecurringAmount({
    frequency = "month",
    frequencyName = "frequency",
    ...props
}: ComponentProps<typeof MoneyField> & {
    frequency?: Frequency;
    frequencyName?: string;
}) {
    return (
        <MoneyField {...props}>
            <ListSelectField
                name={frequencyName}
                label={`${props.label} frequency`}
                showLabel={false}
                defaultValue={frequency}
                items={FREQUENCIES}
                className="text-muted-foreground"
            />
        </MoneyField>
    );
}

export function CurrencyField({
    value = "AUD",
    hint,
}: {
    value?: string;
    hint?: string;
}) {
    return (
        <Field
            name="currency"
            label="Currency"
            defaultValue={value}
            pattern="[A-Z]{3}"
            maxLength={3}
            autoCapitalize="characters"
            onInput={(event) => {
                event.currentTarget.value = event.currentTarget.value
                    .toUpperCase()
                    .replace(/[^A-Z]/g, "");
            }}
            required
            hint={hint}
            help="Use the currency of the account or asset, such as AUD, USD or GBP. Stash keeps currencies separate; it does not silently convert a foreign balance into Australian dollars."
        />
    );
}

export function LoanFields({
    loan,
    name,
    type = "personal",
}: {
    loan?: Liability;
    name?: string;
    type?: LiabilityInput["type"];
}) {
    return (
        <div className="space-y-4">
            <Field
                name="loanName"
                label="Loan name"
                defaultValue={loan?.name ?? name}
                placeholder="e.g. Vehicle finance"
                maxLength={160}
                required
            />
            <FormGrid>
                <SelectField
                    name="loanType"
                    label="Debt type"
                    defaultValue={loan?.type ?? type}
                >
                    <option value="mortgage">Mortgage</option>
                    <option value="vehicle">Vehicle finance</option>
                    <option value="personal">Personal loan</option>
                    <option value="credit">Credit card</option>
                    <option value="other">Other</option>
                </SelectField>
                <MoneyField
                    name="balance"
                    label="Current balance owing"
                    help="Enter the amount still owed as a positive number, from your latest loan statement. This is different from the original amount you borrowed."
                    defaultValue={loan?.currentBalance ?? ""}
                />
            </FormGrid>
            <FormGrid>
                <MoneyField
                    name="startBalance"
                    label="Original amount borrowed"
                    defaultValue={loan?.startBalance ?? ""}
                />
                <NumberField
                    name="interestRate"
                    label="Interest rate"
                    help="Use the annual rate from your loan statement, rather than the comparison rate. Enter 6.24 for a rate of 6.24%."
                    suffix="% p.a."
                    decimals={3}
                    min="0"
                    max="100"
                    defaultValue={loan?.interestRate ?? 0}
                    required
                />
            </FormGrid>
            <FormGrid>
                <RecurringAmount
                    name="payment"
                    label="Scheduled payment"
                    help="Enter the repayment for one selected period. This helps with planning; entering it does not record a payment or transfer money."
                    defaultValue={loan?.minimumPayment ?? 0}
                    frequency={loan?.frequency}
                />
                <Field
                    name="nextPaymentDate"
                    label="Next repayment date"
                    type="date"
                    defaultValue={loan?.nextPaymentDate ?? ""}
                    hint="Adds this loan to your bills calendar. The repayment already counts in Budget."
                />
            </FormGrid>
        </div>
    );
}

export function readLoan(
    form: FormData,
    currency: string,
    linkedAccountId: string | null = null,
): LiabilityInput {
    return {
        name: fieldText(form, "loanName"),
        type: fieldText(form, "loanType") as LiabilityInput["type"],
        currency,
        startBalance: fieldNumber(form, "startBalance"),
        currentBalance: fieldNumber(form, "balance"),
        interestRate: fieldNumber(form, "interestRate"),
        minimumPayment: fieldNumber(form, "payment"),
        nextPaymentDate: fieldText(form, "nextPaymentDate") || null,
        frequency: fieldText(form, "frequency") as Frequency,
        linkedAccountId,
        balanceSource:
            fieldText(form, "balanceSource") === "bank" ? "bank" : "manual",
    };
}
