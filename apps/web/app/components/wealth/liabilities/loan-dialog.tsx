"use client";

import { recordHref } from "@repo/database/records/links";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    SelectGroup,
    SelectLabel,
    SelectSeparator,
} from "@repo/design-system/components/select";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { IconCreditCard, IconPencil } from "@tabler/icons-react";
import { useState } from "react";
import { useWealthCommand } from "@/lib/wealth/client";
import type { BankAccount, Liability, WealthState } from "@/lib/wealth/types";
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
    currency,
    noTriggerIcon = false,
    customTrigger,
    ...control
}: {
    loan?: Liability;
    accounts: BankAccount[];
    currency?: WealthState["reportingCurrency"];
    noTriggerIcon?: boolean;
    customTrigger?: React.ReactElement;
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
                    "AUD", // fieldText(form, "currency") ?? currency,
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
                accounts={accounts}
                currency={currency}
                reset={reset}
                accountId={accountId}
                setAccountId={setAccountId}
                setBalanceSource={(value) =>
                    setBalanceSource(value as "manual" | "bank")
                }
                selectedAccount={selectedAccount ?? null}
            />

            <section className="rounded-lg border border-kumo-line/50 bg-kumo-tint/30 px-5 py-5 sm:px-6">
                <h3 className="font-[650] text-[15px]">Balance tracking</h3>
                <p className="mb-6 text-kumo-subtle text-xs">
                    Choose between manually recording repayments as you go, or
                    have Stash automatically update your loan every time your
                    linked account balance changes.
                </p>

                <SelectField
                    name="balanceSource"
                    label="Balance tracking"
                    value={balanceSource}
                    onValueChange={(value) =>
                        setBalanceSource(value === "bank" ? "bank" : "manual")
                    }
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
}
