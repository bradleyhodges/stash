"use client";
import { isBillCharge } from "@repo/database/budget-matching/matcher";
import { transactionHref } from "@repo/database/records/transaction-links";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPencil } from "@tabler/icons-react";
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
import { TransactionCategoryField } from "./category-field";

export function ReviewTransaction({
    transaction: row,
    categories,
    ...control
}: {
    transaction: Transaction;
    categories: TransactionCategory[];
} & EntryDialogControl) {
    const [category, setCategory] = useState("");
    const [isTransfer, setIsTransfer] = useState(row.isTransfer);
    const checkboxId = useId();
    const save = useTransactionCommand();

    return (
        <EntryDialog
            url={transactionHref(row)}
            returnUrl="/transactions"
            {...control}
            title="Review transaction"
            onOpen={() => {
                setCategory(
                    row.categorisedBy === "you"
                        ? row.category
                        : categoryValue(categories, row.category),
                );
                setIsTransfer(row.isTransfer);
            }}
            submitDisabled={!category}
            description={`${row.merchant || row.description} · ${money(row.amount, row.currency)}`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Review ${row.merchant || row.description}`}
                    icon={<IconPencil className="size-4" />}
                    className="size-10 shrink-0 grow-0 hover:bg-kumo-tint hover:text-primary dark:hover:text-blue-300"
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
                    defaultValue={row.note}
                    maxLength={1000}
                />
            </FormGrid>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex items-center gap-2 text-sm"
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
            <p className="text-kumo-subtle text-sm">
                Your changes are kept separately from the bank record and take
                priority over rules.
            </p>
            <RuleDialog
                categories={categories}
                initial={transactionRuleDraft({ ...row, category, isTransfer })}
                trigger={
                    <button
                        type="button"
                        className="min-h-11 rounded text-left text-primary text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 dark:text-blue-300"
                    >
                        Create a rule for similar payments
                    </button>
                }
            />
            {isBillCharge(row) && !isTransfer && (
                <TransactionBillLink transaction={row} />
            )}
        </EntryDialog>
    );
}
