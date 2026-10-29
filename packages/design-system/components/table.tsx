"use client";
import Link from "next/link";
import type * as React from "react";

import { cn } from "../lib/utils";
import {
    TableCell as BaseTableCell,
    TableFooter as BaseTableFooter,
    TableHeader as BaseTableHeader,
    TableRow as BaseTableRow,
} from "./ui/table";

export { Table, TableBody, TableCaption, TableHead } from "./ui/table";

export function TableHeader({
    className,
    ...props
}: React.ComponentProps<"thead">) {
    return (
        <BaseTableHeader
            data-slot="table-header"
            className={cn(
                "[&_tr]:border-b [&_tr>th:first-child]:pl-4! [&_tr>th:last-child]:pr-4!",
                className,
            )}
            {...props}
        />
    );
}

export function TableFooter({
    className,
    ...props
}: React.ComponentProps<"tfoot">) {
    return (
        <BaseTableFooter
            data-slot="table-footer"
            className={cn(
                "border-t bg-kumo-muted/50 font-medium [&>tr]:last:border-b-0",
                className,
            )}
            {...props}
        />
    );
}

export function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
    return (
        <BaseTableRow
            data-slot="table-row"
            className={cn(
                "border-b transition-colors hover:bg-kumo-muted/50 has-aria-expanded:bg-kumo-muted/50 data-[state=selected]:bg-kumo-muted [&_td:first-child]:pl-4 [&_td:last-child]:pr-4",
                className,
            )}
            {...props}
        />
    );
}

export function TableCell({
    className,
    href,
    target,
    children,
    linkClassName,
    onClick,
    ...props
}: React.ComponentProps<"td"> & {
    href?: string;
    target?: string;
    linkClassName?: string;
    onClick?: (
        event: React.MouseEvent<HTMLTableDataCellElement | HTMLAnchorElement>,
    ) => void;
}) {
    if (href) {
        return (
            <BaseTableCell
                data-slot="table-cell"
                className={cn(
                    "p-0 align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0 *:[[role=checkbox]]:translate-y-0.5 [&>a]:block [&>a]:w-full [&>a]:p-2 first:[&>a]:pl-4 last:[&>a]:pr-4",
                    className,
                )}
                {...props}
            >
                <Link
                    href={href}
                    target={target}
                    className={linkClassName}
                    onClick={onClick}
                >
                    {children}
                </Link>
            </BaseTableCell>
        );
    }

    return (
        <BaseTableCell
            data-slot="table-cell"
            className={cn(
                "p-2 align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0 *:[[role=checkbox]]:translate-y-0.5",
                className,
            )}
            onClick={onClick}
            {...props}
        >
            {children}
        </BaseTableCell>
    );
}
