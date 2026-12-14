"use client";

import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectLabel,
    SelectTrigger,
    SelectValue,
} from "@repo/design-system/components/select";
import type { JSX } from "react";
import type { TransactionCategory } from "@/lib/transactions/types";
import { Field } from "../../forms/field";
import { CategoryIcon } from "../../shared/category-icon";

/**
 * Groups category choices and retains a saved value after it stops being offered for new
 * assignments.
 *
 * @param props - Available categories, current and previous values, and a selection
 *   callback.
 */
export const TransactionCategoryField = ({
    categories,
    value,
    onValueChange,
    previousValue,
    retainedValue,
}: {
    categories: TransactionCategory[];
    value: string;
    onValueChange: (value: string) => void;
    previousValue?: string;
    retainedValue?: string;
}): JSX.Element => {
    const groups = new Map<string, TransactionCategory[]>();
    for (const category of categories) {
        const entries = groups.get(category.group) ?? [];
        entries.push(category);
        groups.set(category.group, entries);
    }

    // Keep an unavailable saved category visible until the user deliberately changes it
    const retained =
        retainedValue &&
        !categories.some((category) => category.name === retainedValue)
            ? retainedValue
            : null;
    const hint =
        retained && value === retained
            ? "This saved category is no longer available for new assignments."
            : !categories.length
              ? "Categories are currently unavailable. Refresh the page to try again."
              : !value && previousValue
                ? `Choose a shared category to replace “${previousValue}”.`
                : undefined;

    return (
        <Field
            label="Category"
            hint={hint}
            name="category"
            value={value}
            required
            disabled={!categories.length && !retained}
        >
            {(control) => (
                <Select<string>
                    name="category"
                    required
                    disabled={!categories.length && !retained}
                    value={value || null}
                    onValueChange={(next) => onValueChange(next ?? "")}
                    items={[
                        ...(retained
                            ? [{ value: retained, label: retained }]
                            : []),
                        ...categories.map((category) => ({
                            value: category.name,
                            label: category.name,
                        })),
                    ]}
                >
                    <SelectTrigger
                        {...control}
                        className="w-full min-w-0 bg-field-solid text-base font-medium data-placeholder:text-muted-foreground"
                    >
                        <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>

                    <SelectContent position="popper">
                        {retained && (
                            <SelectGroup>
                                <SelectLabel>Saved category</SelectLabel>

                                <SelectItem
                                    value={retained}
                                    className="*:[span]:last:gap- relative flex min-h-6 w-full cursor-pointer items-center gap-2 rounded-sm px-3 py-1.5 text-base font-medium outline-hidden transition-colors select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center"
                                >
                                    {retained}
                                </SelectItem>
                            </SelectGroup>
                        )}

                        {Array.from(groups, ([group, entries]) => (
                            <SelectGroup key={group}>
                                <SelectLabel>{group}</SelectLabel>

                                {entries.map((category) => (
                                    <SelectItem
                                        key={category.id}
                                        value={category.name}
                                        className="*:[span]:last:gap- relative flex min-h-6 w-full cursor-pointer items-center gap-2 rounded-sm px-3 py-1.5 text-base font-medium outline-hidden transition-colors select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center"
                                    >
                                        <CategoryIcon
                                            category={category}
                                            className="mr-2"
                                        />

                                        {category.name}
                                    </SelectItem>
                                ))}
                            </SelectGroup>
                        ))}
                    </SelectContent>
                </Select>
            )}
        </Field>
    );
};
