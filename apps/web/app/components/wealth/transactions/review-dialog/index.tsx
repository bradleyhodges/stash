"use client";

import { isBillCharge } from "@repo/database/budget-matching/matcher";
import { Badge } from "@repo/design-system/components/badge";
import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconConnection,
    IconMoodPuzzled,
    IconPencil,
    IconTransactionDollar,
} from "@tabler/icons-react";
import { AnimatePresence, domMax, LazyMotion, m } from "motion/react";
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
import { EntryDialog, type EntryDialogControl } from "../../forms/entry-dialog";
import { Field } from "../../forms/field";
import { FormGrid } from "../../forms/form-layout";
import { fieldText } from "../../forms/values";
import { TransactionBillLink } from "../../matching/transaction-link";
import { RuleDialog } from "../../rules/rule-dialog";
import { MerchantCorrectionAction } from "../table/merchant/fix-match/trigger";
import { MerchantLogo } from "../table/merchant/logo";
import { BudgetItemField } from "./budget-item-field";
import { TransactionCategoryField } from "./category-field";

/**
 * Edits a transaction's review fields and retains the current category and transfer state
 * when the dialog opens.
 *
 * @param props - The transaction, category choices and dialog controls.
 */
export const ReviewTransaction = ({
    transaction: row,
    categories,
    triggerClassName,
    ...control
}: {
    transaction: Transaction;
    categories: TransactionCategory[];
    triggerClassName?: string;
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
            {...control}
            url={false}
            title={
                <span className="flex flex-row items-center gap-2 font-bold">
                    <IconTransactionDollar
                        stroke={2}
                        className="size-5 opacity-60"
                    />
                    <span>Edit transaction classification</span>
                </span>
            }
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
            description={`${row.description} for ${money(row.amount, row.currency)}`}
            trigger={
                <Button
                    variant="ghost"
                    shape="square"
                    aria-label={`Review ${row.merchant || row.description}`}
                    icon={<IconPencil className="size-4" />}
                    className={cn(
                        "size-10 shrink-0 grow-0 hover:bg-primary/10 hover:text-primary dark:hover:text-blue-300",
                        triggerClassName,
                    )}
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
            footerAside={
                <RuleDialog
                    categories={categories}
                    initial={transactionRuleDraft({
                        ...row,
                        category,
                        isTransfer,
                    })}
                    trigger={
                        <Button
                            type="button"
                            variant="secondary"
                            className="mr-auto text-sm text-primary md:mr-0 dark:text-blue-300"
                            aria-label="Create a rule for similar payments"
                            icon={IconConnection}
                        >
                            <span
                                className="block md:hidden"
                                aria-hidden={true}
                                data-slot="mobile-label"
                            >
                                Create match rule
                            </span>
                            <span
                                className="hidden md:block"
                                aria-hidden={true}
                                data-slot="desktop-label"
                            >
                                Create a rule for similar payments
                            </span>
                        </Button>
                    }
                />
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

            <LazyMotion features={domMax}>
                <AnimatePresence
                    key="merchant-animate"
                    mode="wait"
                    initial={false}
                >
                    {!isTransfer &&
                        !row.isTransfer &&
                        !row.transfer &&
                        row.presentation?.kind !== "transfer" && (
                            <m.div
                                initial={{ scale: 0.98, opacity: 0, height: 0 }}
                                animate={{
                                    scale: 1,
                                    opacity: 1,
                                    height: "auto",
                                }}
                                exit={{ scale: 0.98, opacity: 0, height: 0 }}
                                transition={{
                                    duration: 0.1,
                                    ease: "easeInOut",
                                }}
                                className="flex flex-col gap-1"
                                data-slot="field-layout"
                                key="merchant-field-layout"
                            >
                                <label
                                    htmlFor="merchant"
                                    className="flex items-center gap-1 text-sm font-semibold text-[#32373d] dark:text-foreground"
                                    data-slot="field-label"
                                >
                                    Merchant
                                    <Badge
                                        variant="secondary"
                                        className="text-gray-500"
                                    >
                                        Optional
                                    </Badge>
                                </label>

                                <div className="flex flex-row items-center justify-between gap-3 rounded-xl border border-kumo-line bg-kumo-tint/60 p-1 pl-3">
                                    {row.merchant ? (
                                        <div className="flex min-w-0 flex-row items-center gap-2 font-medium">
                                            <MerchantLogo
                                                transaction={row}
                                                data-slot="merchant-logo"
                                                containerClassName="size-8 rounded-full shrink-0"
                                                className="size-6.5 rounded-full lg:size-6"
                                            />

                                            <span className="truncate">
                                                {row.merchant}
                                            </span>
                                        </div>
                                    ) : (
                                        <div className="flex min-w-0 flex-row items-center gap-3 font-medium">
                                            <IconMoodPuzzled
                                                stroke={2}
                                                className="shrink-0"
                                            />

                                            <p className="min-w-0 wrap-anywhere">
                                                <span className="font-semibold">
                                                    We dunno!
                                                </span>{" "}
                                                <span className="text-kumo-subtle">
                                                    Stash couldn't automatically
                                                    match this transaction to a
                                                    merchant.
                                                </span>
                                            </p>
                                        </div>
                                    )}

                                    <div className="flex shrink-0 flex-row items-center gap-1 pl-1">
                                        <div className="h-6 w-px border-l border-kumo-line" />

                                        <MerchantCorrectionAction
                                            transaction={row}
                                        />
                                    </div>
                                </div>
                            </m.div>
                        )}
                </AnimatePresence>
            </LazyMotion>

            {isBillCharge({ ...row, isTransfer }) && !row.transfer && (
                <BudgetItemField
                    transaction={row}
                    value={budgetItemId}
                    onChange={setBudgetItemId}
                />
            )}

            <div className="flex flex-col gap-2">
                <span
                    aria-hidden={true}
                    className="flex items-center gap-1 text-sm font-semibold text-[#32373d] dark:text-foreground"
                    data-slot="field-label"
                >
                    Mark as a transfer
                    <Badge variant="secondary" className="text-gray-500">
                        Optional
                    </Badge>
                </span>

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
            </div>

            {isBillCharge(row) && !isTransfer && (
                <TransactionBillLink transaction={row} />
            )}
        </EntryDialog>
    );
};
