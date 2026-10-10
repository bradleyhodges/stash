"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { IconPencil } from "@tabler/icons-react";
import { type ReactElement, useId, useState } from "react";
import { useTransactionCommand } from "@/lib/transactions/client";
import { categoryValue } from "@/lib/transactions/rule-draft";
import type {
    TransactionCategory,
    TransactionRule,
} from "@/lib/transactions/types";
import { EntryDialog, Field, FormGrid, fieldText, SelectField } from "./form";
import { TransactionCategoryField } from "./transaction-category-field";

export function RuleDialog({
    rule,
    initial,
    categories,
    trigger,
}: {
    rule?: TransactionRule;
    initial?: Omit<TransactionRule, "id">;
    categories: TransactionCategory[];
    trigger?: ReactElement;
}) {
    const defaults = rule ?? initial;
    const [category, setCategory] = useState("");
    const checkboxId = useId();
    const save = useTransactionCommand();
    return (
        <EntryDialog
            title={rule ? "Edit rule" : "Add rule"}
            onOpen={() =>
                setCategory(categoryValue(categories, defaults?.category ?? ""))
            }
            submitDisabled={!category}
            description="Choose a distinctive word or phrase in the merchant name or bank description."
            trigger={
                trigger ??
                (rule ? (
                    <Button
                        variant="ghost"
                        shape="square"
                        aria-label={`Edit ${rule.name}`}
                        icon={<IconPencil className="size-4" />}
                    />
                ) : undefined)
            }
            onSubmit={(form, requestId) =>
                save({
                    action: "rule.save",
                    rule: {
                        id: rule?.id ?? requestId,
                        name: fieldText(form, "name"),
                        pattern: fieldText(form, "pattern"),
                        category: fieldText(form, "category"),
                        direction: fieldText(
                            form,
                            "direction",
                        ) as TransactionRule["direction"],
                        isTransfer: form.get("transfer") === "on",
                        enabled: form.get("enabled") === "on",
                    },
                })
            }
        >
            <Field
                label="Rule name"
                name="name"
                maxLength={120}
                defaultValue={defaults?.name}
                required
            />
            <Field
                label="Merchant or description contains"
                name="pattern"
                minLength={2}
                maxLength={160}
                defaultValue={defaults?.pattern}
                required
                placeholder="e.g. electricity provider"
            />
            <FormGrid>
                <TransactionCategoryField
                    categories={categories}
                    value={category}
                    onValueChange={setCategory}
                    previousValue={defaults?.category}
                />
                <SelectField
                    label="Applies to"
                    name="direction"
                    defaultValue={defaults?.direction ?? "any"}
                >
                    <option value="any">Money in or out</option>
                    <option value="income">Money in</option>
                    <option value="expense">Money out</option>
                </SelectField>
            </FormGrid>
            <label
                htmlFor={`${checkboxId}-1`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-1`}
                    name="transfer"
                    defaultChecked={defaults?.isTransfer}
                />
                Mark matching transactions as transfers
            </label>
            <label
                htmlFor={`${checkboxId}-2`}
                className="flex items-center gap-2 text-sm"
            >
                <Checkbox
                    id={`${checkboxId}-2`}
                    name="enabled"
                    defaultChecked={defaults?.enabled ?? true}
                />
                Rule is active
            </label>
        </EntryDialog>
    );
}
