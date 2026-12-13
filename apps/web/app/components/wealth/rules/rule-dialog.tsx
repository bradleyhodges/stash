"use client";

import { ruleConditionsSchema } from "@repo/database/transactions/rule-conditions";
import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { createPublicId } from "@repo/shared/records/identifiers";
import { IconPencil } from "@tabler/icons-react";
import type { JSX } from "react";
import { type ReactElement, useId, useRef, useState } from "react";
import { useTransactionCommand } from "@/lib/transactions/client";
import {
    conditionGroups,
    type RuleConditionRow,
    ruleConditionRows,
} from "@/lib/transactions/rule-conditions";
import { categoryValue } from "@/lib/transactions/rule-draft";
import type {
    TransactionCategory,
    TransactionRule,
} from "@/lib/transactions/types";
import { EntryDialog } from "../forms/entry-dialog";
import { Field } from "../forms/field";
import { FormGrid } from "../forms/form-layout";
import { SelectField } from "../forms/select-field";
import { fieldText } from "../forms/values";
import { TransactionCategoryField } from "../transactions/review-dialog/category-field";
import { RuleConditionEditor } from "./condition-editor";

/**
 * Edits an existing transaction rule or prepares a new draft with the supplied category and
 * conditions.
 *
 * @param props - The saved rule or defaults, available categories and trigger.
 */
export const RuleDialog = ({
    rule,
    initial,
    categories,
    trigger,
}: {
    rule?: TransactionRule;
    initial?: Omit<TransactionRule, "id">;
    categories: TransactionCategory[];
    trigger?: ReactElement;
}): JSX.Element => {
    const defaults = rule ?? initial;
    const draftId = useRef("");
    const [category, setCategory] = useState("");
    const [dragging, setDragging] = useState(false);
    const [conditions, setConditions] = useState<RuleConditionRow[]>([]);
    const checkboxId = useId();
    const save = useTransactionCommand();

    return (
        <EntryDialog
            title={rule ? "Edit rule" : "Add rule"}
            onOpen={() => {
                draftId.current = rule?.id ?? createPublicId("rule");
                setCategory(
                    rule?.category ??
                        categoryValue(categories, defaults?.category ?? ""),
                );
                setConditions(ruleConditionRows(defaults));
                setDragging(false);
            }}
            submitDisabled={!categories.length && !rule?.category}
            escapeDismissDisabled={dragging}
            description="Match phrases in the merchant name or bank description, then choose what happens to those payments."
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
            onSubmit={(form) => {
                const parsed = ruleConditionsSchema.safeParse(
                    conditionGroups(conditions),
                );
                if (!parsed.success)
                    throw new Error(
                        "Each condition needs 2–160 characters. Add up to 20 conditions.",
                    );

                return save({
                    action: "rule.save",
                    rule: {
                        id: rule?.id ?? draftId.current,
                        name: fieldText(form, "name"),
                        pattern: parsed.data[0][0],
                        conditions: parsed.data,
                        category,
                        direction: fieldText(
                            form,
                            "direction",
                        ) as TransactionRule["direction"],
                        isTransfer: form.get("transfer") === "on",
                        enabled: form.get("enabled") === "on",
                    },
                });
            }}
        >
            <Field
                label="Rule name"
                name="name"
                maxLength={120}
                defaultValue={defaults?.name}
                required
            />

            <RuleConditionEditor
                rows={conditions}
                onChange={setConditions}
                onDraggingChange={setDragging}
            />

            <FormGrid>
                <TransactionCategoryField
                    categories={categories}
                    value={category}
                    onValueChange={setCategory}
                    previousValue={defaults?.category}
                    retainedValue={rule?.category}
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
};
