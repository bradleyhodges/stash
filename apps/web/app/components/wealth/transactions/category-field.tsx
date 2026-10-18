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
import type { TransactionCategory } from "@/lib/transactions/types";
import { Field } from "../forms/field";

/** All category editors use the same database catalogue, including its display groups. */
export function TransactionCategoryField({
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
}) {
    const groups = new Map<string, TransactionCategory[]>();
    for (const category of categories) {
        const entries = groups.get(category.group) ?? [];
        entries.push(category);
        groups.set(category.group, entries);
    }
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
                        className="h-11! w-full min-w-0 text-base!"
                    >
                        <SelectValue placeholder="Choose a category" />
                    </SelectTrigger>
                    <SelectContent position="popper">
                        {retained && (
                            <SelectGroup>
                                <SelectLabel>Saved category</SelectLabel>
                                <SelectItem
                                    value={retained}
                                    className="min-h-10 px-3 text-[15px]"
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
                                        className="min-h-10 px-3 text-[15px]"
                                    >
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
}
