"use client";

import {
    Autocomplete,
    AutocompleteInput,
    AutocompleteItem,
    AutocompleteList,
    AutocompletePopup,
} from "@repo/design-system/components/ui/autocomplete";
import { cn } from "@repo/design-system/lib/utils";
import { type ReactElement, useState } from "react";
import { usePayeeSearch, usePayees } from "@/lib/wealth/payees";

/** New names belong to the budget draft until its transaction is saved. */
export const PayeeInput = ({
    value,
    payeeId,
    onChange,
    className,
    ...props
}: {
    value: string;
    payeeId?: string | null;
    onChange: (value: { merchant: string; payeeId: string | null }) => void;
    id?: string;
    "aria-label"?: string;
    "aria-describedby"?: string;
    className?: string;
    disabled?: boolean;
}): ReactElement => {
    const [open, setOpen] = useState(false);
    const search = usePayeeSearch(value);
    const query = usePayees({ search, limit: 30 }, open);
    const payees = query.data?.payees ?? [];

    /** Resolves a selected match while retaining the ID of an unchanged draft value. */
    const changeMerchant = (merchant: string): void => {
        const selected = payees.find((payee) => payee.name === merchant);
        onChange({
            merchant,
            payeeId:
                selected?.id ?? (merchant === value ? (payeeId ?? null) : null),
        });
    };

    return (
        <Autocomplete
            value={value}
            items={payees.map((payee) => payee.name)}
            filter={null}
            open={open}
            onOpenChange={setOpen}
            openOnInputClick
            onValueChange={changeMerchant}
        >
            <AutocompleteInput
                {...props}
                className={cn("h-9 w-full", className)}
                placeholder="Search or add a payee"
                maxLength={160}
            />

            <AutocompletePopup>
                <AutocompleteList>
                    {(name: string) => (
                        <AutocompleteItem
                            key={name}
                            value={name}
                            className="min-h-11"
                        >
                            {name}
                        </AutocompleteItem>
                    )}
                </AutocompleteList>

                {query.isFetching && (
                    <p
                        role="status"
                        className="px-3 py-2 text-sm text-kumo-subtle"
                    >
                        Loading payees…
                    </p>
                )}

                {query.error && (
                    <p
                        role="status"
                        className="px-3 py-2 text-sm text-kumo-subtle"
                    >
                        Suggestions are unavailable. You can still enter a payee
                        name.
                    </p>
                )}

                {!query.isFetching && !query.error && !payees.length && (
                    <p className="px-3 py-2 text-sm text-kumo-subtle">
                        {value.trim()
                            ? "This payee will be added when you save your budget."
                            : "Enter a name to add your first payee."}
                    </p>
                )}

                {query.data?.pagination.hasMore && (
                    <p className="px-3 py-2 text-xs text-kumo-subtle">
                        Keep typing to narrow the matches.
                    </p>
                )}
            </AutocompletePopup>
        </Autocomplete>
    );
};
