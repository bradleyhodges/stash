"use client";

import type { Frequency, Liability, LiabilityInput } from "@/lib/wealth/types";
import {
    Field,
    FormGrid,
    fieldNumber,
    fieldText,
    MoneyField,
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

export function CurrencyField({
    value = "AUD",
    hint = "Three-letter currency code. Reports currently total AUD only.",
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
            required
            hint={hint}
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
                    defaultValue={loan?.currentBalance ?? ""}
                />
            </FormGrid>
            <FormGrid>
                <MoneyField
                    name="startBalance"
                    label="Original amount borrowed"
                    defaultValue={loan?.startBalance ?? ""}
                />
                <Field
                    name="interestRate"
                    label="Annual interest rate (%)"
                    type="number"
                    min="0"
                    max="100"
                    step="0.001"
                    defaultValue={loan?.interestRate ?? 0}
                    required
                />
            </FormGrid>
            <FormGrid>
                <MoneyField
                    name="payment"
                    label="Scheduled payment"
                    defaultValue={loan?.minimumPayment ?? 0}
                />
                <FrequencyField value={loan?.frequency} />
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
        frequency: fieldText(form, "frequency") as Frequency,
        linkedAccountId,
        balanceSource:
            fieldText(form, "balanceSource") === "bank" ? "bank" : "manual",
    };
}
