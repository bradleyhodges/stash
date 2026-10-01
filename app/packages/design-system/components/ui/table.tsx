"use client";

import { cn } from "@repo/design-system/lib/utils";
import Link from "next/link";
import * as React from "react";

function Table({ className, ...props }: React.ComponentProps<"table">) {
    return (
        <div
            data-slot="table-container"
            className="relative w-full overflow-x-auto"
        >
            <table
                data-slot="table"
                className={cn("w-full caption-bottom text-sm", className)}
                {...props}
            />
        </div>
    );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
    return (
        <thead
            data-slot="table-header"
            className={cn(
                "[&_tr]:border-b [&_tr>th:first-child]:pl-4! [&_tr>th:last-child]:pr-4!",
                className,
            )}
            {...props}
        />
    );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
    return (
        <tbody
            data-slot="table-body"
            className={cn("[&_tr:last-child]:border-0", className)}
            {...props}
        />
    );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
    return (
        <tfoot
            data-slot="table-footer"
            className={cn(
                "bg-kumo-muted/50 border-t font-medium [&>tr]:last:border-b-0",
                className,
            )}
            {...props}
        />
    );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
    return (
        <tr
            data-slot="table-row"
            className={cn(
                "hover:bg-kumo-muted/50 has-aria-expanded:bg-kumo-muted/50 data-[state=selected]:bg-kumo-muted border-b transition-colors [&_td:first-child]:pl-4 [&_td:last-child]:pr-4",
                className,
            )}
            {...props}
        />
    );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
    return (
        <th
            data-slot="table-head"
            className={cn(
                "text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap has-[[role=checkbox]]:pr-0 *:[[role=checkbox]]:translate-y-0.5",
                className,
            )}
            {...props}
        />
    );
}

function TableCell({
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
            <td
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
            </td>
        );
    }

    return (
        <td
            data-slot="table-cell"
            className={cn(
                "p-2 align-middle whitespace-nowrap has-[[role=checkbox]]:pr-0 *:[[role=checkbox]]:translate-y-0.5",
                className,
            )}
            onClick={onClick}
            {...props}
        >
            {children}
        </td>
    );
}

function TableCaption({
    className,
    ...props
}: React.ComponentProps<"caption">) {
    return (
        <caption
            data-slot="table-caption"
            className={cn("text-muted-foreground mt-4 text-sm", className)}
            {...props}
        />
    );
}

export {
    Table,
    TableBody,
    TableCaption,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
};
