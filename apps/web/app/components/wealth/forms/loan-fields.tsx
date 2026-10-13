"use client";
import { availableLoanFields } from "@repo/database/wealth/loan-terms";
import { type ReactNode, useState } from "react";
import {
    createLoanForm,
    linkLoanForm,
    loanFormValues,
    toggleLoanSync,
    updateLoanField,
} from "@/lib/wealth/loan-form";
import type {
    BankLoanTerms,
    Liability,
    LiabilityInput,
    LoanSyncedField,
} from "@/lib/wealth/types";
import { Field } from "./field";
import { FormGrid } from "./form-layout";
import { MoneyField, NumberField } from "./number-field";
import { RecurringAmount } from "./recurring-amount";
import { SelectField } from "./select-field";
import { SyncedLoanField } from "./synced-loan-field";
import { today } from "./values";

export function LoanFields({
    loan,
    name,
    type = "personal",
    linkedAccountId = loan?.linkedAccountId ?? null,
    bankTerms = loan?.bankLoanTerms ?? null,
    bankBalance,
    bankTracking = loan
        ? loan.balanceSource === "bank"
        : Boolean(linkedAccountId),
}: {
    loan?: Liability;
    name?: string;
    type?: LiabilityInput["type"];
    linkedAccountId?: string | null;
    bankTerms?: BankLoanTerms | null;
    bankBalance?: number | null;
    bankTracking?: boolean;
}) {
    const [state, setState] = useState(() =>
        createLoanForm(loan, { loanName: name, loanType: type }),
    );
    const [manualBalance, setManualBalance] = useState(
        String(loan?.currentBalance ?? ""),
    );
    if (state.accountId !== linkedAccountId || state.terms !== bankTerms)
        setState(
            linkLoanForm(state, linkedAccountId, bankTerms, {
                loanName: name,
                loanType: type,
            }),
        );
    const values = loanFormValues(state);
    const available = availableLoanFields(bankTerms);
    const linkedBalance =
        bankBalance === null || bankBalance === undefined
            ? (loan?.effectiveBalance ?? "")
            : Math.max(0, -bankBalance);
    const change = (field: keyof typeof values, value: string) =>
        setState((current) => updateLoanField(current, field, value));
    const synced = (
        field: LoanSyncedField,
        label: string,
        controls: Record<string, string>,
        children: ReactNode,
    ) => (
        <SyncedLoanField
            label={label}
            locked={state.syncedFields.includes(field)}
            available={available.includes(field)}
            onToggle={() =>
                setState((current) => toggleLoanSync(current, field))
            }
            values={controls}
        >
            {children}
        </SyncedLoanField>
    );
    return (
        <div className="space-y-4">
            <input
                type="hidden"
                name="syncedFields"
                value={JSON.stringify(state.syncedFields)}
            />
            {bankTracking && (
                <input
                    type="hidden"
                    name="balance"
                    value={loan?.currentBalance ?? linkedBalance}
                />
            )}
            <Field
                name="loanName"
                label="Loan name"
                value={values.loanName}
                onChange={(event) =>
                    change("loanName", event.currentTarget.value)
                }
                placeholder="e.g. Vehicle finance"
                maxLength={160}
                required
            />
            <FormGrid>
                <SelectField
                    name="loanType"
                    label="Debt type"
                    value={values.loanType}
                    onValueChange={(value) => change("loanType", value)}
                >
                    <option value="mortgage">Mortgage</option>
                    <option value="vehicle">Vehicle finance</option>
                    <option value="personal">Personal loan</option>
                    <option value="credit">Credit card</option>
                    <option value="other">Other</option>
                </SelectField>
                <MoneyField
                    name={bankTracking ? "bankBalance" : "balance"}
                    label="Current balance owing"
                    help={
                        bankTracking
                            ? "Uses the latest linked-account balance. Switch Balance tracking to Manual to maintain this amount yourself."
                            : "Enter the amount still owed as a positive number, from your latest loan statement. This is different from the original amount you borrowed."
                    }
                    value={bankTracking ? String(linkedBalance) : manualBalance}
                    onChange={(event) =>
                        setManualBalance(event.currentTarget.value)
                    }
                    readOnly={bankTracking}
                />
            </FormGrid>
            <FormGrid>
                {synced(
                    "startBalance",
                    "Original amount borrowed",
                    { startBalance: values.startBalance },
                    <MoneyField
                        name="startBalance"
                        label="Original amount borrowed"
                        value={values.startBalance}
                        onChange={(event) =>
                            change("startBalance", event.currentTarget.value)
                        }
                    />,
                )}
                {synced(
                    "interestRate",
                    "Interest rate",
                    { interestRate: values.interestRate },
                    <NumberField
                        name="interestRate"
                        label="Interest rate"
                        help="Use the annual rate from your loan statement, rather than the comparison rate. Enter 6.24 for a rate of 6.24%."
                        suffix="% p.a."
                        decimals={3}
                        min="0"
                        max="100"
                        value={values.interestRate}
                        onChange={(event) =>
                            change("interestRate", event.currentTarget.value)
                        }
                        required
                    />,
                )}
            </FormGrid>
            <FormGrid>
                {synced(
                    "minimumPayment",
                    "Scheduled payment",
                    {
                        payment: values.minimumPayment,
                        frequency: values.frequency,
                    },
                    <RecurringAmount
                        name="payment"
                        label="Scheduled payment"
                        help="Enter the repayment for one selected period. This helps with planning; entering it does not record a payment or transfer money."
                        value={values.minimumPayment}
                        onChange={(event) =>
                            change("minimumPayment", event.currentTarget.value)
                        }
                        frequencyValue={values.frequency}
                        onFrequencyChange={(value) =>
                            change("frequency", value)
                        }
                    />,
                )}
                <Field
                    name="nextPaymentDate"
                    label="Next repayment date"
                    type="date"
                    value={values.nextPaymentDate}
                    onValueChange={(value) => change("nextPaymentDate", value)}
                    hint="Adds this loan to your bills calendar. The repayment already counts in Budget."
                />
            </FormGrid>
            <FormGrid>
                {synced(
                    "startDate",
                    "Loan start date",
                    { startDate: values.startDate },
                    <Field
                        name="startDate"
                        label="Loan start date"
                        type="date"
                        value={values.startDate}
                        onValueChange={(value) => change("startDate", value)}
                        max={today()}
                        required
                        help="The date the loan was established. This anchors repayment history and estimated lifetime cost."
                    />,
                )}
                {synced(
                    "endDate",
                    "Contractual end date",
                    { endDate: values.endDate },
                    <Field
                        name="endDate"
                        label="Contractual end date"
                        type="date"
                        value={values.endDate}
                        min={values.startDate || undefined}
                        onValueChange={(value) => change("endDate", value)}
                        help="Optional lender maturity date. Your projected payoff can be earlier when you budget extra repayments."
                    />,
                )}
            </FormGrid>
            <FormGrid>
                {synced(
                    "repaymentType",
                    "Repayment type",
                    { repaymentType: values.repaymentType },
                    <SelectField
                        name="repaymentType"
                        label="Repayment type"
                        value={values.repaymentType}
                        onValueChange={(value) =>
                            change("repaymentType", value)
                        }
                    >
                        <option value="">Not specified</option>
                        <option value="PRINCIPAL_AND_INTEREST">
                            Principal and interest
                        </option>
                        <option value="INTEREST_ONLY">Interest only</option>
                    </SelectField>,
                )}
                {synced(
                    "rateType",
                    "Rate type",
                    { rateType: values.rateType },
                    <SelectField
                        name="rateType"
                        label="Rate type"
                        value={values.rateType}
                        onValueChange={(value) => change("rateType", value)}
                    >
                        <option value="">Not specified</option>
                        <option value="VARIABLE">Variable</option>
                        <option value="FIXED">Fixed</option>
                    </SelectField>,
                )}
            </FormGrid>
            {available.length > 0 && (
                <p className="text-kumo-subtle text-xs">
                    Locked values follow your linked account. Unlock a value to
                    maintain it yourself, or use its link button to resume
                    syncing.
                </p>
            )}
        </div>
    );
}
