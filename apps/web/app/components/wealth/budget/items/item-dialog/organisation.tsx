import {
    SelectGroup,
    SelectItem,
    SelectSeparator,
} from "@repo/design-system/components/select";
import { cn } from "@repo/design-system/lib/utils";
import {
    BUDGET_PRIORITIES,
    type BudgetEditorItem,
    type BudgetPriority,
} from "@repo/shared/budget/editor-types";
import type { JSX } from "react";
import { env } from "@/env";
import Link from "@/lib/link";
import { Field } from "../../../forms/field";
import { FormGrid } from "../../../forms/form-layout";
import { ListSelectField, SelectField } from "../../../forms/select-field";
import { PayeeInput } from "../../../payees/input";
import { BudgetPriorityIcon } from "../priority-icon";

import type { BudgetItemFieldContext } from "./fields";

/** Edits the category, priority and payee used to group and identify the budget item. */
export const BudgetOrganisationFields = ({
    item,
    entry,
    categories,
    update,
}: Pick<
    BudgetItemFieldContext,
    "item" | "entry" | "categories" | "update"
>): JSX.Element => (
    <>
        {" "}
        <FormGrid>
            <SelectField
                name="category"
                label="Category"
                value={item.category}
                onValueChange={(value) =>
                    update({
                        category: value ?? "Uncategorised",
                    })
                }
                className={cn(
                    item.category?.toLowerCase() === "uncategorised" &&
                        "[&>*[data-slot='select-value']]:text-muted-foreground!",
                )}
            >
                {categories.find(
                    (category) => category?.toLowerCase() === "uncategorised",
                ) && (
                    <>
                        <SelectGroup>
                            <SelectItem value="" disabled>
                                {item.category}
                            </SelectItem>
                        </SelectGroup>

                        <SelectSeparator />
                    </>
                )}

                <SelectGroup>
                    {categories
                        .filter(
                            (category) =>
                                category?.toLowerCase() !== "uncategorised",
                        )
                        .map((category) => (
                            <SelectItem key={category} value={category}>
                                {category}
                            </SelectItem>
                        ))}
                </SelectGroup>
            </SelectField>

            <ListSelectField
                name="priority"
                label="Priority"
                help={
                    <>
                        Priority helps Stash organise your budget and bills by
                        ensuring high-priority items are paid every month,
                        providing suggestions when your income doesn't cover all
                        expenses, and other helpful features.{" "}
                        <Link
                            href={`${env.NEXT_PUBLIC_DOCS_URL}/features/budgeting/priorities`}
                            target="_blank"
                            prefetch={false}
                        >
                            Learn more
                        </Link>
                    </>
                }
                value={item.priority}
                items={Object.entries(BUDGET_PRIORITIES).map(
                    ([value, label]) => ({
                        value,
                        label,
                        icon: (
                            <BudgetPriorityIcon
                                priority={value as BudgetPriority}
                            />
                        ),
                    }),
                )}
                onValueChange={(value) =>
                    update({
                        priority: value as BudgetEditorItem["priority"],
                    })
                }
            />
        </FormGrid>
        <Field
            label="Payee"
            help={`Enter the name of the person, business, or organisation that ${entry ? "you usually pay for this item" : "you'll be paying"}`}
        >
            {(field) => (
                <PayeeInput
                    {...field}
                    value={item.merchant}
                    payeeId={item.payeeId}
                    onChange={update}
                />
            )}
        </Field>
    </>
);
