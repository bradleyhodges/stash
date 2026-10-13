"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { useId } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { money } from "@/lib/wealth/format";
import { AccountLabel } from "../shared/account-label";

export function PaymentChoice({
    row,
    checked,
    disabled,
    onCheckedChange,
}: {
    row: Transaction;
    checked: boolean;
    disabled?: boolean;
    onCheckedChange: (checked: boolean) => void;
}) {
    const id = useId();
    return (
        <label
            htmlFor={id}
            className="flex min-h-16 cursor-pointer items-center gap-3 border-kumo-line/60 border-b px-3 py-3 last:border-b-0 hover:bg-kumo-tint/40"
        >
            <Checkbox
                id={id}
                checked={checked}
                aria-label={`Select ${row.merchant || row.description} on ${row.date?.slice(0, 10)}`}
                disabled={disabled}
                onCheckedChange={(value) => onCheckedChange(value === true)}
            />
            <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-sm">
                    {row.merchant || row.description}
                </span>
                <span className="block truncate text-kumo-subtle text-xs">
                    {row.description}
                </span>
                <span className="block text-kumo-subtle text-xs">
                    {row.date?.slice(0, 10)} ·{" "}
                    <AccountLabel
                        name={row.accountName}
                        logo={row.accountLogo}
                    />
                </span>
            </span>
            <span className="shrink-0 text-sm tabular-nums">
                {money(Math.abs(row.amount ?? 0), row.currency)}
            </span>
        </label>
    );
}
