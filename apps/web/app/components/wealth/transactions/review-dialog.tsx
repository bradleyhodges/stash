"use client";

import { isBillCharge } from "@repo/database/budget-matching/matcher";
import { transactionHref } from "@repo/database/records/transaction-links";
import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { IconPencil } from "@tabler/icons-react";
import type { JSX } from "react";
import { useId, useState } from "react";
import { useTransactionCommand } from "@/lib/transactions/client";
import {
    categoryValue,
    transactionRuleDraft,
} from "@/lib/transactions/rule-draft";
import type {
    Transaction,
    TransactionCategory,
} from "@/lib/transactions/types";
import { money } from "@/lib/wealth/format";
import { EntryDialog, type EntryDialogControl } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { fieldText } from "../forms/values";
import { TransactionBillLink } from "../matching/transaction-link";
import { RuleDialog } from "../rules/rule-dialog";
import { BudgetItemField } from "./budget-item-field";
import { TransactionCategoryField } from "./category-field";
import { MerchantCorrectionAction } from "./merchant-correction-action";

/**
 * Edits a transaction's review fields and retains the current category and transfer state
 * when the dialog opens.
 *
 * @param props - The transaction, category choices and dialog controls.
 */
export const ReviewTransaction = ({
    transaction: row,
    categories,
    ...control
}: {
    transaction: Transaction;
    categories: TransactionCategory[];
} & EntryDialogControl): JSX.Element => {
    const initialCategory =
        row.categorisedBy === "you"
            ? row.category
            : categoryValue(categories, row.category);
    const [category, setCategory] = useState("");
    const [isTransfer, setIsTransfer] = useState(row.isTransfer);
    const [budgetItemId, setBudgetItemId] = useState(row.budgetItemId ?? "");
    const [note, setNote] = useState(row.note);
    const checkboxId = useId();
    const save = useTransactionCommand();

    return (
        <EntryDialog
            url={transactionHref(row)}
            returnUrl="/transactions"
            {...control}
            title="Review transaction"
            fieldsetClassName="dark:[&_label]:text-foreground dark:[&_[role=combobox]]:bg-kumo-base dark:[&_[role=combobox]]:text-foreground"
            trackFormChanges={false}
            dirty={
                category !== initialCategory ||
                isTransfer !== row.isTransfer ||
                budgetItemId !== (row.budgetItemId ?? "") ||
                note !== row.note
            }
            onOpen={() => {
                setCategory(initialCategory);
                setIsTransfer(row.isTransfer);
                setBudgetItemId(row.budgetItemId ?? "");
                setNote(row.note);
            }}
            submitDisabled={!categories.length && !initialCategory}
            description={`${row.merchant || row.description} · ${money(row.amount, row.currency)}`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Review ${row.merchant || row.description}`}
                    icon={<IconPencil className="size-4" />}
                    className="size-10 shrink-0 grow-0 hover:bg-primary/10 hover:text-primary dark:hover:text-blue-300"
                />
            }
            onSubmit={(form) =>
                save({
                    action: "annotate",
                    connectionId: row.connectionId,
                    accountId: row.accountId,
                    transactionId: row.id,
                    category,
                    note: fieldText(form, "note"),
                    isTransfer: form.get("transfer") === "on",
                    budgetItemId: isTransfer ? null : budgetItemId || null,
                })
            }
        >
            <FormGrid>
                <TransactionCategoryField
                    categories={categories}
                    value={category}
                    onValueChange={setCategory}
                    previousValue={row.category}
                    retainedValue={
                        row.categorisedBy === "you" ? row.category : undefined
                    }
                />

                <Field
                    label="Note"
                    name="note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={1000}
                />
            </FormGrid>

            {isBillCharge({ ...row, isTransfer }) && !row.transfer && (
                <BudgetItemField
                    transaction={row}
                    value={budgetItemId}
                    onChange={setBudgetItemId}
                />
            )}

            <label
                htmlFor={`${checkboxId}-1`}
                className="flex cursor-pointer items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="transfer"
                    checked={isTransfer}
                    onCheckedChange={(checked) =>
                        setIsTransfer(checked === true)
                    }
                    className="size-4"
                />
                This is a transfer between my accounts
            </label>

            <p className="text-sm text-kumo-subtle">
                Your changes are kept separately from the bank record and take
                priority over rules.
            </p>

            <div className="flex flex-col items-start gap-1">
                {!isTransfer &&
                    !row.isTransfer &&
                    !row.transfer &&
                    row.presentation?.kind !== "transfer" && (
                        <MerchantCorrectionAction transaction={row} />
                    )}

                <RuleDialog
                    categories={categories}
                    initial={transactionRuleDraft({
                        ...row,
                        category,
                        isTransfer,
                    })}
                    trigger={
                        <button
                            type="button"
                            className="min-h-11 rounded text-left text-sm text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:text-blue-300"
                        >
                            Create a rule for similar payments
                        </button>
                    }
                />

                {isBillCharge(row) && !isTransfer && (
                    <TransactionBillLink transaction={row} />
                )}
            </div>
        </EntryDialog>
    );
};
