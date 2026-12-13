"use client";

import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { FieldLegend, FieldSet } from "@repo/design-system/components/field";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { ScrollArea } from "@repo/design-system/components/scroll-area";
import { cn } from "@repo/design-system/lib/utils";
import { IconFilter } from "@tabler/icons-react";
import type { JSX } from "react";
import { type ReactNode, useId, useState } from "react";
import { Field } from "@/app/components/wealth/forms/field";

export interface FilterOption {
    value: string;
    label: string;
    group?: string;
    content?: ReactNode;
}

/**
 * Keeps filter changes in a searchable draft until the user applies the selection.
 *
 * @param props - The filter label, available options, committed selection and apply
 *   callback.
 */
export const TransactionSelectionFilter = ({
    label,
    options,
    value,
    onApply,
    disabled,
    className,
}: {
    label: string;
    options: FilterOption[];
    value: string[];
    onApply: (value: string[]) => void;
    disabled?: boolean;
    className?: string;
}): JSX.Element => {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState(value);
    const [search, setSearch] = useState("");
    const id = useId();
    const selectedValues = new Set(draft);
    const filtered = options.filter((option) =>
        `${option.label} ${option.group ?? ""}`
            .toLocaleLowerCase()
            .includes(search.toLocaleLowerCase()),
    );
    const groups = new Map<string, FilterOption[]>();
    for (const option of filtered) {
        const key = option.group ?? label;
        groups.set(key, [...(groups.get(key) ?? []), option]);
    }

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                if (next) {
                    setDraft(value);
                    setSearch("");
                }
                setOpen(next);
            }}
        >
            <PopoverTrigger
                disabled={disabled}
                render={
                    <Button
                        variant="secondary"
                        icon={
                            <IconFilter
                                stroke={2}
                                className="size-4 opacity-60"
                            />
                        }
                        className={cn(
                            "min-w-0 text-base data-placeholder:text-muted-foreground",
                            value.length > 0
                                ? "bg-primary/5 text-primary ring-primary/20"
                                : "bg-white font-medium",
                            className,
                        )}
                    />
                }
            >
                {value.length
                    ? `${label} · ${value.length}`
                    : `All ${label.toLowerCase()}`}
            </PopoverTrigger>

            <PopoverContent
                align="start"
                className="max-h-(--available-height) w-[min(22rem,calc(100vw-2rem))] gap-0 p-1"
            >
                <Field
                    label={`Search ${label.toLowerCase()}`}
                    type="search"
                    value={search}
                    showLabel={false}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={`Find ${label.toLowerCase()}…`}
                />

                <ScrollArea className="relative mt-2 flex h-60 flex-col gap-4">
                    {[...groups].map(([group, entries]) => (
                        <FieldSet key={group} className="relative gap-1">
                            <FieldLegend className="mb-0 w-full px-2 py-1.5 text-xs! text-muted-foreground">
                                {group}
                            </FieldLegend>

                            {entries.map((option) => (
                                <label
                                    key={option.value}
                                    htmlFor={`${id}-${option.value}`}
                                    className="relative flex min-h-6 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-1.5 text-base font-medium outline-hidden transition-colors select-none hover:bg-muted focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2"
                                    data-haptic="selection"
                                >
                                    <Checkbox
                                        id={`${id}-${option.value}`}
                                        checked={selectedValues.has(
                                            option.value,
                                        )}
                                        onCheckedChange={(checked) =>
                                            setDraft((previous) =>
                                                checked
                                                    ? [
                                                          ...previous,
                                                          option.value,
                                                      ]
                                                    : previous.filter(
                                                          (item) =>
                                                              item !==
                                                              option.value,
                                                      ),
                                            )
                                        }
                                    />

                                    <span className="text-sm">
                                        {option.content ?? option.label}
                                    </span>
                                </label>
                            ))}
                        </FieldSet>
                    ))}

                    {!filtered.length && (
                        <p className="py-4 text-sm text-muted-foreground">
                            No matching {label.toLowerCase()}.
                        </p>
                    )}
                </ScrollArea>

                <div className="flex items-center justify-between border-t pt-1">
                    <Button
                        variant="secondary"
                        className="h-8! text-sm!"
                        onClick={() => setDraft([])}
                    >
                        Clear selection
                    </Button>

                    <Button
                        variant="primary"
                        onClick={() => {
                            onApply(draft);
                            setOpen(false);
                        }}
                        className="h-8! text-sm!"
                    >
                        Apply{draft.length ? ` (${draft.length})` : ""}
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
};
