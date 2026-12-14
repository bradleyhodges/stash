"use client";

import { Button } from "@repo/design-system/components/button";
import { Input } from "@repo/design-system/components/input";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { cn } from "@repo/design-system/lib/utils";
import type { CategoryItem } from "@repo/shared/transactions/categories";
import { IconChevronDown, IconEraser, IconTag } from "@tabler/icons-react";
import { type ReactElement, useState } from "react";
import { CategoryIcon } from "../../../wealth/shared/category-icon";
import { SYMBOL_SECTIONS } from "./symbols";

export type Appearance = Pick<CategoryItem, "colour" | "icon" | "tablerIcon">;

/** Searches paired icons and emoji locally, including common category names. */
export const IconPicker = ({
    value,
    onChange,
}: {
    value: Appearance;
    onChange: (value: Appearance) => void;
}): ReactElement => {
    const [open, setOpen] = useState(false);
    const [emoji, setEmoji] = useState(
        Boolean(value.icon && !value.tablerIcon),
    );
    const [query, setQuery] = useState("");
    const term = query.trim().toLowerCase();
    const sections = Object.entries(SYMBOL_SECTIONS)
        .map(([title, options]) => ({
            title,
            options: options.filter(([symbol, glyph, name]) =>
                [title, symbol.slice(4), glyph, name]
                    .join(" ")
                    .toLowerCase()
                    .includes(term),
            ),
        }))
        .filter(({ options }) => options.length);

    /** Selecting one format always clears the previous format. */
    const choose = (icon: string | null, tablerIcon: string | null): void => {
        onChange({ ...value, icon, tablerIcon });
        setOpen(false);
    };

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                if (next) setQuery("");
                setOpen(next);
            }}
        >
            <PopoverTrigger
                render={
                    <Button
                        type="button"
                        aria-label="Choose icon"
                        className="h-10 gap-2.5 px-3"
                    />
                }
            >
                {value.icon || value.tablerIcon ? (
                    <CategoryIcon category={value} className="size-5 text-lg" />
                ) : (
                    <IconTag
                        aria-hidden="true"
                        className="size-5 text-muted-foreground"
                    />
                )}

                <IconChevronDown
                    className="size-3.5 text-muted-foreground"
                    aria-hidden="true"
                />
            </PopoverTrigger>

            <PopoverContent
                align="start"
                aria-label="Category icon"
                className="w-80 max-w-[calc(100vw-2rem)] gap-2 p-3"
            >
                <Input
                    aria-label="Search icons"
                    placeholder="Search icons and emoji"
                    value={query}
                    onChange={(event) => setQuery(event.currentTarget.value)}
                    onKeyDown={(event) => {
                        // Searching inside a dialog must never submit the surrounding form
                        if (event.key === "Enter") event.preventDefault();
                    }}
                />

                <div className="flex items-center gap-1 py-1.5">
                    {["Icons", "Emoji"].map((label, index) => (
                        <Button
                            key={label}
                            variant="ghost"
                            size="sm"
                            type="button"
                            aria-pressed={emoji === Boolean(index)}
                            onClick={() => setEmoji(Boolean(index))}
                            className="h-8 px-3 text-sm aria-pressed:bg-primary/10 aria-pressed:text-primary"
                        >
                            {label}
                        </Button>
                    ))}

                    <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        icon={IconEraser}
                        className="ml-auto h-8 text-sm"
                        onClick={() => choose(null, null)}
                    >
                        Clear
                    </Button>
                </div>

                <div className="max-h-[min(17rem,40vh)] space-y-3 overflow-y-auto overscroll-contain px-1 py-1">
                    {sections.length === 0 && (
                        <p
                            role="status"
                            className="py-5 text-center text-sm text-muted-foreground"
                        >
                            No matching icons
                        </p>
                    )}

                    {sections.map(({ title, options }) => (
                        <section key={title}>
                            <h4 className="mb-1 px-1 text-xs font-medium text-muted-foreground">
                                {title}
                            </h4>

                            <div className="grid grid-cols-6 gap-1 sm:grid-cols-7">
                                {options.map(([symbol, glyph, name]) => {
                                    const tablerIcon = emoji ? null : symbol;
                                    const icon = emoji ? glyph : null;
                                    const selected = emoji
                                        ? glyph === value.icon
                                        : symbol === value.tablerIcon;

                                    return (
                                        <button
                                            type="button"
                                            key={symbol}
                                            aria-label={name}
                                            title={name}
                                            aria-pressed={selected}
                                            onClick={() =>
                                                choose(icon, tablerIcon)
                                            }
                                            className={cn(
                                                "flex aspect-square items-center justify-center rounded-md text-lg hover:bg-kumo-tint",
                                                selected &&
                                                    "bg-primary/10 text-primary",
                                            )}
                                        >
                                            <CategoryIcon
                                                category={{ tablerIcon, icon }}
                                                className="size-5"
                                                stroke={2}
                                            />
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            </PopoverContent>
        </Popover>
    );
};
