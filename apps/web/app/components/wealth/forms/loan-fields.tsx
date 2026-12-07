"use client";

import { availableLoanFields } from "@repo/database/wealth/loan-terms";
import {
    SelectGroup,
    SelectLabel,
    SelectSeparator,
} from "@repo/design-system/components/select";
import {
    IconCar,
    IconCashRegister,
    IconCreditCard,
    IconHome,
    IconUser,
} from "@tabler/icons-react";
import type { Dispatch, JSX, SetStateAction } from "react";
import { Fragment, type ReactNode, useContext, useState } from "react";
import type { LoanFormState, LoanFormValues } from "@/lib/wealth/loan-form";
import {
    createLoanForm,
    linkLoanForm,
    loanFormValues,
    toggleLoanSync,
    updateLoanField,
} from "@/lib/wealth/loan-form";
import type {
    BankAccount,
    BankLoanTerms,
    Liability,
    LiabilityInput,
    LoanSyncedField,
} from "@/lib/wealth/types";
import { AccountSelectField } from "../forms/account-select-field";
import { FormCurrency } from "./currency-context";
import { Field } from "./field";
import { FormGrid } from "./form-layout";
import { MoneyField, NumberField } from "./number-field";
import { RecurringAmount } from "./recurring-amount";
import { SelectField } from "./select-field";
import { SyncedLoanField } from "./synced-loan-field";
import { today } from "./values";

type LoanFieldsProps = Parameters<typeof useLoanFieldSession>[0];

export const LoanFields = (props: LoanFieldsProps): JSX.Element => {
    const form = useLoanFieldSession(props);
    const { loan, state, values, bankTracking, linkedBalance } = form;

    return (
        <div className="space-y-3">
            <input
                type="hidden"
                name="syncedFields"
                value={JSON.stringify(
                    values.loanType === "credit"
                        ? state.syncedFields.filter(
                              (field) => field !== "minimumPayment",
                          )
                        : state.syncedFields,
                )}
            />

            {bankTracking && (
                <input
                    type="hidden"
                    name="balance"
                    value={loan?.currentBalance ?? linkedBalance}
                />
            )}

            <LoanBasicDetails form={form} />

            <LoanBalanceDetails form={form} />

            <LoanRepaymentDetails form={form} />

            {/* {available.length > 0 && (
                <p className="text-kumo-subtle text-xs">
                    Locked values follow your linked account. Unlock a value to
                    maintain it yourself, or use its link button to resume
                    syncing.
                </p>
            )} */}
        </div>
    );
};

type LoanFieldSession = {
    loan: Liability | undefined;
    state: LoanFormState;
    values: LoanFormValues;
    synced: (
        field: LoanSyncedField,
        label: string,
        controls: Record<string, string>,
        children: ReactNode,
    ) => JSX.Element;
    change: (field: keyof LoanFormValues, value: string) => void;
    manualBalance: string;
    setManualBalance: Dispatch<SetStateAction<string>>;
    bankTracking: boolean;
    linkedBalance: string | number;
    accounts: BankAccount[];
    currency: string;
    reset: () => void;
    accountId: string;
    setAccountId: (value: string) => void;
    setBalanceSource: (value: string) => void;
    selectedAccount: BankAccount | null;
};

/**
 * Keeps manual loan values alongside the fields synchronized from the currently linked
 * account.
 *
 * @param props - Initial terms, the selected account and its balance tracking controls.
 *
 * @returns The active field state, formatted values and update actions.
 */
const useLoanFieldSession = ({
    loan,
    name,
    type = "personal",
    linkedAccountId = loan?.linkedAccountId ?? null,
    bankTerms = loan?.bankLoanTerms ?? null,
    bankBalance,
    bankTracking = loan
        ? loan.balanceSource === "bank"
        : Boolean(linkedAccountId),
    accounts,
    currency,
    reset,
    accountId,
    setAccountId,
    setBalanceSource,
    selectedAccount,
}: {
    loan?: Liability;
    name?: string;
    type?: LiabilityInput["type"];
    linkedAccountId?: string | null;
    bankTerms?: BankLoanTerms | null;
    bankBalance?: number | null;
    bankTracking?: boolean;
    accounts: BankAccount[];
    currency?: string;
    reset: () => void;
    accountId: string;
    setAccountId: (value: string) => void;
    setBalanceSource: (value: string) => void;
    selectedAccount: BankAccount | null;
}): LoanFieldSession => {
    const formCurrency = useContext(FormCurrency);
    const [state, setState] = useState(() =>
        createLoanForm(loan, { loanName: name, loanType: type }),
    );

    // Keep the manual edit available if the user switches away from bank tracking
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

    // Preserve a missing bank balance separately from a bank balance of zero
    const linkedBalance =
        bankBalance === undefined
            ? (loan?.effectiveBalance ?? "")
            : bankBalance === null
              ? ""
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
            selectedAccount={selectedAccount}
        >
            {children}
        </SyncedLoanField>
    );

    return {
        loan,
        state,
        values,
        synced,
        change,
        manualBalance,
        setManualBalance,
        bankTracking,
        linkedBalance,
        accounts,
        currency: currency ?? loan?.currency ?? formCurrency,
        reset,
        accountId,
        setAccountId,
        setBalanceSource,
        selectedAccount,
    };
};

const LoanAccountSelectField = ({
    loan,
    accounts,
    accountId,
    setAccountId,
    setBalanceSource,
    selectedAccount,
    className,
}: {
    loan?: Liability;
    accounts: BankAccount[];
    currency: string;
    reset: () => void;
    accountId: string;
    setAccountId: (value: string) => void;
    setBalanceSource: (value: string) => void;
    selectedAccount: BankAccount | null;
    className?: string;
}) => {
    // Get the unique institution names for the categories
    const groups = Array.from(
        new Set(accounts.map((account) => account.institution)),
    );

    // Add the accounts for each institution into the institution group as child arrays with the institution name as the group label
    const groupedAccounts = groups.map((group) => ({
        id: group ?? "",
        name: group ?? "Other accounts",
        accounts: accounts
            .filter((account) => account.institution === group)
            // Sort the accounts by name
            ?.sort((a, b) => a.name.localeCompare(b.name)),
    }));

    return (
        <AccountSelectField
            accounts={accounts}
            name="linkedAccountId"
            label="Linked loan account"
            value={accountId}
            onValueChange={(value) => {
                setAccountId(value);
                setBalanceSource(value ? "bank" : "manual");
            }}
            help="Link the loan account itself, not the account you pay from. This prevents counting the same debt twice."
            hint={
                !loan && selectedAccount
                    ? "Available details are filled in below. Enter any missing values from your statement."
                    : undefined
            }
            className={className}
        >
            <SelectGroup>
                <option value="">No bank account — track manually</option>

                {loan?.linkedAccountId &&
                    !accounts.some(
                        (account) => account.id === loan.linkedAccountId,
                    ) && (
                        <option
                            key={loan.linkedAccountId}
                            value={loan.linkedAccountId}
                        >
                            Current linked account
                        </option>
                    )}
            </SelectGroup>

            <SelectSeparator />

            {groupedAccounts
                ?.sort((a, b) => a.name.localeCompare(b.name))
                ?.map((group, index) => (
                    <Fragment key={group.id}>
                        <SelectGroup>
                            <SelectLabel>{group.name}</SelectLabel>

                            {group.accounts.map((account) => (
                                <option key={account.id} value={account.id}>
                                    {account.name}
                                </option>
                            ))}

                            {index < groupedAccounts.length - 1 && (
                                <SelectSeparator />
                            )}
                        </SelectGroup>
                    </Fragment>
                ))}
        </AccountSelectField>
    );
};

const LoanBasicDetails = ({ form }: { form: LoanFieldSession }) => {
    const {
        loan,
        values,
        change,
        accounts,
        currency,
        reset,
        accountId,
        setAccountId,
        setBalanceSource,
        selectedAccount,
    } = form;

    return (
        <section className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-5 py-5 sm:px-6">
            <h3 className="text-[15px] font-[650]">Basic details</h3>

            <p className="mb-6 text-xs text-kumo-subtle">
                These details make it easier to find and track your liability
                later on.
            </p>

            <div className="space-y-4">
                <FormGrid>
                    <Field
                        name="loanName"
                        label="Liability nickname"
                        value={values.loanName}
                        onChange={(event) =>
                            change("loanName", event.currentTarget.value)
                        }
                        maxLength={160}
                        required
                        placeholders={[
                            "e.g. ANZ Home Loan",
                            "e.g. CommBank Car Loan (My Car)",
                            "e.g. Afterpay",
                            "e.g. Bankwest Credit Card",
                        ]}
                    />

                    <SelectField
                        name="loanType"
                        label="Debt type"
                        value={values.loanType}
                        onValueChange={(value) => change("loanType", value)}
                    >
                        <option value="mortgage">
                            <IconHome className="size-4" stroke={2} />

                            <span>Mortgage</span>
                        </option>

                        <option value="vehicle">
                            <IconCar className="size-4" stroke={2} />

                            <span>Vehicle finance</span>
                        </option>

                        <option value="personal">
                            <IconUser className="size-4" stroke={2} />

                            <span>Personal loan</span>
                        </option>

                        <option value="credit">
                            <IconCreditCard className="size-4" stroke={2} />

                            <span>Credit card</span>
                        </option>

                        <option value="other">
                            <IconCashRegister className="size-4" stroke={2} />

                            <span>Other</span>
                        </option>
                    </SelectField>
                </FormGrid>

                <div className="w-full">
                    <LoanAccountSelectField
                        loan={loan}
                        accounts={accounts}
                        currency={currency}
                        reset={reset}
                        accountId={accountId}
                        setAccountId={setAccountId}
                        setBalanceSource={setBalanceSource}
                        selectedAccount={selectedAccount}
                    />

                    {(loan || !selectedAccount) && (
                        <p className="mt-1 text-xs text-kumo-subtle">
                            Link a bank account to import balances, interest
                            rates, and other loan details.
                        </p>
                    )}
                </div>
            </div>
        </section>
    );
};

const LoanBalanceDetails = ({ form }: { form: LoanFieldSession }) => {
    const {
        values,
        synced,
        change,
        manualBalance,
        setManualBalance,
        bankTracking,
        linkedBalance,
        currency,
    } = form;

    return (
        <section className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-5 py-5 sm:px-6">
            <h3 className="text-[15px] font-[650]">About your loan</h3>

            <p className="mb-6 text-xs text-kumo-subtle">
                Provide the key details of your loan to help Stash track it
                accurately.
            </p>

            <div className="space-y-4">
                <FormGrid>
                    {synced(
                        "startBalance",
                        values.loanType === "credit"
                            ? "Credit limit"
                            : "Original amount borrowed",
                        { startBalance: values.startBalance },
                        <MoneyField
                            currency={currency}
                            name="startBalance"
                            label={
                                values.loanType === "credit"
                                    ? "Credit limit"
                                    : "Original amount borrowed"
                            }
                            value={values.startBalance}
                            onChange={(event) =>
                                change(
                                    "startBalance",
                                    event.currentTarget.value,
                                )
                            }
                            help={`Enter ${values.loanType === "credit" ? "your card's credit limit" : "the amount you initially borrowed"}, not the amount you currently owe.`}
                        />,
                    )}

                    <MoneyField
                        currency={currency}
                        name={bankTracking ? "bankBalance" : "balance"}
                        label="Current balance owing"
                        help={
                            bankTracking
                                ? "Uses the latest linked-account balance. Switch Balance tracking to Manual to maintain this amount yourself."
                                : undefined
                        }
                        value={
                            bankTracking ? String(linkedBalance) : manualBalance
                        }
                        onChange={(event) =>
                            setManualBalance(event.currentTarget.value)
                        }
                        readOnly={bankTracking}
                        disabled={bankTracking}
                    />
                </FormGrid>

                <FormGrid className="sm:grid-cols-1 md:grid-cols-3">
                    <div className="w-full">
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
                                    change(
                                        "interestRate",
                                        event.currentTarget.value,
                                    )
                                }
                                required
                            />,
                        )}
                    </div>

                    <div className="w-full">
                        {synced(
                            "rateType",
                            "Rate type",
                            { rateType: values.rateType },
                            <SelectField
                                name="rateType"
                                label="Rate type"
                                value={values.rateType}
                                onValueChange={(value) =>
                                    change("rateType", value)
                                }
                            >
                                <option value="">Not specified</option>

                                <option value="VARIABLE">Variable</option>

                                <option value="FIXED">Fixed</option>
                            </SelectField>,
                        )}
                    </div>

                    <div className="w-full">
                        {synced(
                            "startDate",
                            "Loan start date",
                            { startDate: values.startDate },
                            <Field
                                name="startDate"
                                label="Loan start date"
                                type="date"
                                value={values.startDate}
                                onValueChange={(value) =>
                                    change("startDate", value)
                                }
                                max={today()}
                                required
                                help="The date the loan was established. This anchors repayment history and estimated lifetime cost."
                            />,
                        )}
                    </div>
                </FormGrid>
            </div>
        </section>
    );
};

const LoanRepaymentDetails = ({ form }: { form: LoanFieldSession }) => {
    const { values, synced, change, currency } = form;

    return (
        <section className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-5 py-5 sm:px-6">
            <h3 className="text-[15px] font-[650]">Repayments</h3>

            <p className="mb-6 text-xs text-kumo-subtle">
                Tell us about how you currently repay your loan.
            </p>

            <div className="space-y-4">
                <FormGrid>
                    {values.loanType === "credit" ? (
                        <div>
                            <FormGrid className="grid-cols-2 gap-3">
                                <NumberField
                                    name="creditMinimumPercentage"
                                    label="Percentage"
                                    suffix="%"
                                    decimals={3}
                                    min="0.001"
                                    max="100"
                                    required
                                    value={values.creditMinimumPercentage}
                                    onChange={(event) =>
                                        change(
                                            "creditMinimumPercentage",
                                            event.currentTarget.value,
                                        )
                                    }
                                    help="Percentage of the balance owing to repay each month."
                                />

                                <MoneyField
                                    currency={currency}
                                    name="creditMinimumFloor"
                                    label="Baseline floor"
                                    required={false}
                                    value={values.creditMinimumFloor}
                                    onChange={(event) =>
                                        change(
                                            "creditMinimumFloor",
                                            event.currentTarget.value,
                                        )
                                    }
                                    help="Optional minimum dollar amount each month. Leave blank to use only the percentage."
                                />
                            </FormGrid>

                            <input
                                type="hidden"
                                name="frequency"
                                value="month"
                            />

                            <p className="mt-1 text-xs text-kumo-subtle">
                                Monthly: the greater amount, up to the balance
                                owing.
                            </p>
                        </div>
                    ) : (
                        synced(
                            "minimumPayment",
                            "Minimum payment",
                            {
                                payment: values.minimumPayment,
                                frequency: values.frequency,
                            },
                            <RecurringAmount
                                currency={currency}
                                name="payment"
                                label="Minimum payment"
                                help="Enter the minimum repayment amount your lender requires you to pay each period. This is different to the amount you actually pay each period."
                                value={values.minimumPayment}
                                onChange={(event) =>
                                    change(
                                        "minimumPayment",
                                        event.currentTarget.value,
                                    )
                                }
                                frequencyValue={values.frequency}
                                onFrequencyChange={(value) =>
                                    change("frequency", value)
                                }
                            />,
                        )
                    )}

                    <div>
                        <Field
                            name="nextPaymentDate"
                            label="Next repayment date"
                            type="date"
                            value={values.nextPaymentDate}
                            onValueChange={(value) =>
                                change("nextPaymentDate", value)
                            }
                        />

                        <p className="mt-1 text-xs text-kumo-subtle">
                            The repayment will be added to your bills calendar.
                        </p>
                    </div>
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
            </div>
        </section>
    );
};
