"use client";

import dayjs from "@repo/dayjs";
import { Checkbox } from "@repo/design-system/components/checkbox";
import {
    Timestamp,
    useDisplayFormats,
} from "@repo/design-system/components/time";
import type { JSX } from "react";
import { useId } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { money } from "@/lib/wealth/format";
import { AccountLabel } from "../shared/account-label";

/**
 * Links a selectable bank payment to its date, amount and merchant or description.
 *
 * @param props - The payment record, selected state and toggle callback.
 */
export const PaymentChoice = ({
    row,
    checked,
    disabled,
    onCheckedChange,
}: {
    row: Transaction;
    checked: boolean;
    disabled?: boolean;
    onCheckedChange: (checked: boolean) => void;
}): JSX.Element => {
    const id = useId();
    const display = useDisplayFormats();
    const date = row.date ? dayjs(row.date) : null;
    const merchant = row.merchant || row.description;
    const merchantDescriptionSame = merchant === row.description;

    return (
        <label
            htmlFor={id}
            className="flex min-h-16 cursor-pointer items-center gap-5 border-b border-kumo-line/60 px-4 py-3 last:border-b-0 hover:bg-kumo-tint/40"
        >
            <Checkbox
                id={id}
                checked={checked}
                aria-label={`Select ${row.merchant || row.description} on ${date?.format("D MMM YYYY")}`}
                disabled={disabled}
                onCheckedChange={(value) => onCheckedChange(value === true)}
            />

            <span className="min-w-0 flex-1">
                <span className="block h-4 truncate text-sm font-semibold">
                    {merchant}
                </span>

                {!merchantDescriptionSame && (
                    <span className="block h-4 truncate text-xs text-kumo-subtle">
                        {row.description}
                    </span>
                )}

                <span className="flex h-4 flex-row items-center gap-2 text-xs text-kumo-subtle">
                    <span className="leading-none">
                        <Timestamp
                            value={row.date?.slice(0, 10)}
                            format={display?.dateFormat ?? "DD/MM/YYYY"}
                            tooltip={false}
                        />
                    </span>

                    <AccountLabel
                        className="gap-1 leading-none"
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
};
