"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { FieldLegend, FieldSet } from "@repo/design-system/components/field";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { IconFilter } from "@tabler/icons-react";
import { type ReactNode, useId, useState } from "react";
import { Field } from "../forms/field";

export interface FilterOption {
    value: string;
    label: string;
    group?: string;
    content?: ReactNode;
}
export function TransactionSelectionFilter({
    label,
    options,
    value,
    onApply,
    disabled,
}: {
    label: string;
    options: FilterOption[];
    value: string[];
    onApply: (value: string[]) => void;
    disabled?: boolean;
}) {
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
                render={<Button variant="secondary" icon={<IconFilter />} />}
            >
                {value.length
                    ? `${label} · ${value.length}`
                    : `All ${label.toLowerCase()}`}
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className="max-h-(--available-height) w-[min(22rem,calc(100vw-2rem))] gap-3"
            >
                <PopoverTitle>{label}</PopoverTitle>
                <Field
                    label={`Search ${label.toLowerCase()}`}
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={`Find ${label.toLowerCase()}…`}
                />
                <div className="flex max-h-64 flex-col gap-4 overflow-y-auto overscroll-contain">
                    {[...groups].map(([group, entries]) => (
                        <FieldSet key={group} className="gap-1">
                            <FieldLegend className="mb-1 text-muted-foreground text-xs!">
                                {group}
                            </FieldLegend>
                            {entries.map((option) => (
                                <label
                                    key={option.value}
                                    htmlFor={`${id}-${option.value}`}
                                    className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-2 py-1 hover:bg-muted"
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
                        <p className="py-4 text-muted-foreground text-sm">
                            No matching {label.toLowerCase()}.
                        </p>
                    )}
                </div>
                <div className="flex items-center justify-between border-t pt-3">
                    <Button variant="ghost" onClick={() => setDraft([])}>
                        Clear selection
                    </Button>
                    <Button
                        variant="primary"
                        onClick={() => {
                            onApply(draft);
                            setOpen(false);
                        }}
                    >
                        Apply{draft.length ? ` (${draft.length})` : ""}
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}
