"use client";
import type { Liability, LiabilityInput } from "@/lib/wealth/types";
import { Field } from "./field";
import { FormGrid } from "./form-layout";
import { MoneyField, NumberField } from "./number-field";
import { RecurringAmount } from "./recurring-amount";
import { SelectField } from "./select-field";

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
