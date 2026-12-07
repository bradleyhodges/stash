"use client";

import { Button } from "@repo/design-system/components/button";
import { recordHref } from "@repo/shared/records/links";
import { IconCreditCard, IconPencil } from "@tabler/icons-react";
import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import { useInstanceIdentity } from "@/app/context/instance-config";
import { useWealthCommand } from "@/lib/wealth/client";
import type {
    BankAccount,
    BankLoanTerms,
    Liability,
    WealthState,
} from "@/lib/wealth/types";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { LoanFields } from "../forms/loan-fields";
import { readLoan } from "../forms/loan-values";
import { SelectField } from "../forms/select-field";
import { fieldText } from "../forms/values";

/** Edit the loan and submit its account link, balance source and saved currency together. */
export const LoanDialog = ({
    loan,
    accounts,
    currency,
    noTriggerIcon = false,
    customTrigger,
    ...control
}: LoanSessionOptions & {
    noTriggerIcon?: boolean;
    customTrigger?: React.ReactElement;
} & EntryDialogControl): React.JSX.Element => {
    const save = useWealthCommand();
    const {
        accountId,
        balanceSource,
        bankTerms,
        loanCurrency,
        reset,
        selectedAccount,
        setAccountId,
        setBalanceSource,
    } = useLoanAccountSession({ loan, accounts, currency });

    return (
        <EntryDialog
            fieldsetClassName="space-y-3"
            url={recordHref("liability", loan?.id ?? "new")}
            returnUrl={"/liabilities"}
            {...control}
            onOpen={reset}
            title={
                <div className="flex flex-row items-center gap-2">
                    <IconCreditCard
                        stroke={2}
                        className="size-6 text-kumo-subtle"
                    />

                    <span>
                        {loan ? `Editing ${loan.name}` : "Add new liability"}
                    </span>
                </div>
            }
            trigger={
                customTrigger ??
                (loan ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${loan.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined)
            }
            onSubmit={(form, requestId) => {
                const liability = readLoan(
                    form,
                    loanCurrency,
                    fieldText(form, "linkedAccountId") || null,
                );

                return save(
                    loan
                        ? {
                              action: "liability.update",
                              id: loan.id,
                              liability,
                              requestId,
                          }
                        : { action: "liability.create", liability, requestId },
                );
            }}
            className="p-3!"
        >
            <LoanFields
                loan={loan}
                name={selectedAccount?.name}
                type={linkedAccountLoanType(selectedAccount)}
                linkedAccountId={accountId || null}
                bankTerms={bankTerms}
                bankBalance={selectedAccount?.balance}
                bankTracking={balanceSource === "bank"}
                accounts={accounts}
                currency={loanCurrency}
                reset={reset}
                accountId={accountId}
                setAccountId={setAccountId}
                setBalanceSource={setBalanceSource}
                selectedAccount={selectedAccount ?? null}
            />

            <section className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-5 py-5 sm:px-6">
                <Field
                    name="currency"
                    label="Currency"
                    value={loanCurrency}
                    readOnly
                    hint="Uses the saved liability or linked account currency. New manual liabilities use the reporting currency when the form opens."
                />

                <h3 className="text-[15px] font-[650]">Balance tracking</h3>

                <p className="mb-6 text-xs text-kumo-subtle">
                    Choose between manually recording repayments as you go, or
                    have Stash automatically update your loan every time your
                    linked account balance changes.
                </p>

                <SelectField
                    name="balanceSource"
                    label="Balance tracking"
                    value={balanceSource}
                    onValueChange={setBalanceSource}
                    help="Bank tracking uses the latest cached balance. Payments appear in account activity; Stash does not guess their principal and interest split."
                    disabled={!selectedAccount || !accountId}
                >
                    <option value="manual">
                        Manual — update with recorded repayments
                    </option>

                    <option value="bank">
                        Automatic — use the linked bank account
                    </option>
                </SelectField>
            </section>
        </EntryDialog>
    );
};

type LoanSessionOptions = {
    loan?: Liability;
    accounts: BankAccount[];
    currency?: WealthState["reportingCurrency"];
};
type LoanAccountSession = {
    accountId: string;
    balanceSource: Liability["balanceSource"];
    bankTerms: BankLoanTerms | null;
    loanCurrency: string;
    reset: () => void;
    selectedAccount: BankAccount | undefined;
    setAccountId: Dispatch<SetStateAction<string>>;
    setBalanceSource: (value: string) => void;
};

/** Restore saved account tracking when the dialog opens and capture the current currency default. */
const useLoanAccountSession = ({
    loan,
    accounts,
    currency,
}: LoanSessionOptions): LoanAccountSession => {
    const { currency: defaultCurrency } = useInstanceIdentity();
    const initialCurrency = currency ?? defaultCurrency;
    const initialAccountId = loan?.linkedAccountId ?? "";
    const initialBalanceSource = loan?.balanceSource ?? "manual";
    const [sessionCurrency, setSessionCurrency] = useState(initialCurrency);
    const [accountId, setAccountId] = useState(initialAccountId);
    const [balanceSource, setBalanceSource] = useState(initialBalanceSource);

    // Retain the saved terms only while the form still refers to the original linked account.
    const selectedAccount = accounts.find(
        (account) => account.id === accountId,
    );
    const bankTerms =
        selectedAccount?.loanTerms ??
        (accountId === loan?.linkedAccountId
            ? (loan.bankLoanTerms ?? null)
            : null);

    /** Restores the currency, account and balance source captured for this dialog session. */
    const reset = (): void => {
        setSessionCurrency(initialCurrency);
        setAccountId(initialAccountId);
        setBalanceSource(initialBalanceSource);
    };

    return {
        accountId,
        balanceSource,
        bankTerms,
        loanCurrency:
            loan?.currency ?? selectedAccount?.currency ?? sessionCurrency,
        reset,
        selectedAccount,
        setAccountId,
        setBalanceSource: (value: string) =>
            setBalanceSource(value === "bank" ? "bank" : "manual"),
    };
};

/** Map supported bank products to the existing liability editor's defaults. */
const linkedAccountLoanType = (
    account: BankAccount | undefined,
): "mortgage" | "credit" | undefined => {
    if (account?.type === "credit-card") return "credit";
    if (
        account?.type === "loan" &&
        (account.loanTerms?.loanPurpose === "OWNER_OCCUPIED" ||
            account.loanTerms?.loanPurpose === "INVESTMENT")
    )
        return "mortgage";

    return undefined;
};
