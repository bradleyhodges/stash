"use client";
import { recordHref } from "@repo/database/records/links";

import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { BankAccount, Liability } from "@/lib/wealth/types";
import { AccountSelectField } from "../forms/account-select-field";
import { CurrencyField } from "../forms/currency-field";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { LoanFields } from "../forms/loan-fields";
import { readLoan } from "../forms/loan-values";
import { SelectField } from "../forms/select-field";
import { fieldText } from "../forms/values";

export function LoanDialog({
    loan,
    accounts,
    ...control
}: {
    loan?: Liability;
    accounts: BankAccount[];
} & EntryDialogControl) {
    const save = useWealthCommand();
    const [accountId, setAccountId] = useState(loan?.linkedAccountId ?? "");
    const [balanceSource, setBalanceSource] = useState(
        loan?.balanceSource ?? "manual",
    );
    const selectedAccount = accounts.find(
        (account) => account.id === accountId,
    );
    const reset = () => {
        setAccountId(loan?.linkedAccountId ?? "");
        setBalanceSource(loan?.balanceSource ?? "manual");
    };
    return (
        <EntryDialog
            url={recordHref("liability", loan?.id ?? "new")}
            returnUrl={"/liabilities"}
            {...control}
            onOpen={reset}
            title={loan ? "Edit liability" : "Add liability"}
            trigger={
                loan ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${loan.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined
            }
            onSubmit={(form, requestId) => {
                const liability = readLoan(
                    form,
                    fieldText(form, "currency"),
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
        >
            <AccountSelectField
                accounts={accounts}
                name="linkedAccountId"
                label="Matching bank account"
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
            >
                <option value="">No bank account — track manually</option>
                {loan?.linkedAccountId &&
                    !accounts.some(
                        (account) => account.id === loan.linkedAccountId,
                    ) && (
                        <option value={loan.linkedAccountId}>
                            Current linked account
                        </option>
                    )}
                {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                        {account.name} ({account.currency})
                    </option>
                ))}
            </AccountSelectField>
            <LoanFields
                loan={loan}
                name={selectedAccount?.name}
                type={
                    selectedAccount?.type === "credit-card"
                        ? "credit"
                        : selectedAccount?.type === "loan" &&
                            (selectedAccount.loanTerms?.loanPurpose ===
                                "OWNER_OCCUPIED" ||
                                selectedAccount.loanTerms?.loanPurpose ===
                                    "INVESTMENT")
                          ? "mortgage"
                          : undefined
                }
                linkedAccountId={accountId || null}
                bankTerms={
                    selectedAccount?.loanTerms ??
                    (accountId === loan?.linkedAccountId
                        ? (loan.bankLoanTerms ?? null)
                        : null)
                }
                bankBalance={selectedAccount?.balance}
                bankTracking={balanceSource === "bank"}
            />
            <CurrencyField
                key={accountId}
                value={loan?.currency ?? selectedAccount?.currency}
            />
            <SelectField
                name="balanceSource"
                label="Balance tracking"
                value={balanceSource}
                onValueChange={(value) =>
                    setBalanceSource(value === "bank" ? "bank" : "manual")
                }
                help="Bank tracking uses the latest cached balance. Payments appear in account activity; Stash does not guess their principal and interest split."
            >
                <option value="manual">
                    Manual — update with recorded repayments
                </option>
                <option value="bank">
                    Automatic — use the linked bank account
                </option>
            </SelectField>
        </EntryDialog>
    );
}
