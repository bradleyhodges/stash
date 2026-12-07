"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@repo/design-system/components/select";
import {
    IconChevronLeft,
    IconChevronRight,
    IconChevronsLeft,
    IconChevronsRight,
} from "@tabler/icons-react";
import type { JSX } from "react";
import { useId } from "react";

/**
 * Bounds navigation to the current result pages and exposes the supported page sizes.
 *
 * @param props - The current page, result count, selected limit and change handlers.
 */
export const TransactionPagination = ({
    page,
    limit,
    total,
    grouped = false,
    busy,
    onPage,
    onLimit,
}: {
    page: number;
    limit: number;
    total: number;
    grouped?: boolean;
    busy: boolean;
    onPage: (page: number) => void;
    onLimit: (limit: number) => void;
}): JSX.Element => {
    const id = useId();
    const last = Math.max(1, Math.ceil(total / limit));
    const sizes = [10, 25, 50, 100].map((value) => ({
        value: String(value),
        label: String(value),
    }));

    return (
        <nav
            aria-label="Transaction pagination"
            className="flex flex-wrap items-center justify-between gap-4 px-6 py-2 text-sm"
        >
            <div className="flex items-center gap-3">
                <label htmlFor={id} className="w-fit shrink-0">
                    {grouped ? "Entries" : "Rows"} per page
                </label>

                <Select
                    items={sizes}
                    value={String(limit)}
                    disabled={busy}
                    onValueChange={(value) => {
                        if (value) onLimit(Number(value));
                    }}
                >
                    <SelectTrigger id={id} className="w-20">
                        <SelectValue />
                    </SelectTrigger>

                    <SelectContent>
                        <SelectGroup>
                            {sizes.map((size) => (
                                <SelectItem key={size.value} value={size.value}>
                                    {size.label}
                                </SelectItem>
                            ))}
                        </SelectGroup>
                    </SelectContent>
                </Select>
            </div>

            <div className="flex items-center gap-6">
                <p
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                    className="tabular-nums"
                >
                    {total ? (page - 1) * limit + 1 : 0}–
                    {Math.min(page * limit, total)} of{" "}
                    {total.toLocaleString("en-AU")}
                    {grouped && " entries"}
                </p>

                <div className="flex gap-1">
                    <Button
                        type="button"
                        variant="secondary"
                        shape="square"
                        aria-label="First page"
                        disabled={busy || page <= 1}
                        onClick={() => onPage(1)}
                    >
                        <IconChevronsLeft
                            aria-hidden="true"
                            className="size-5"
                        />
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        shape="square"
                        aria-label="Previous page"
                        disabled={busy || page <= 1}
                        onClick={() => onPage(page - 1)}
                    >
                        <IconChevronLeft
                            aria-hidden="true"
                            className="size-5"
                        />
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        shape="square"
                        aria-label="Next page"
                        disabled={busy || page >= last}
                        onClick={() => onPage(page + 1)}
                    >
                        <IconChevronRight
                            aria-hidden="true"
                            className="size-5"
                        />
                    </Button>

                    <Button
                        type="button"
                        variant="secondary"
                        shape="square"
                        aria-label="Last page"
                        disabled={busy || page >= last}
                        onClick={() => onPage(last)}
                    >
                        <IconChevronsRight
                            aria-hidden="true"
                            className="size-5"
                        />
                    </Button>
                </div>
            </div>
        </nav>
    );
};
