"use client";

import {
    Autocomplete,
    AutocompleteInput,
    AutocompleteItem,
    AutocompleteList,
    AutocompletePopup,
} from "@repo/design-system/components/ui/autocomplete";
import { cn } from "@repo/design-system/lib/utils";
import { useState } from "react";
import { usePayeeSearch, usePayees } from "@/lib/wealth/payees";

/** New names belong to the budget draft until its transaction is saved. */
export function PayeeInput({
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
}) {
    const [open, setOpen] = useState(false);
    const search = usePayeeSearch(value);
    const query = usePayees({ search, limit: 30 }, open);
    const payees = query.data?.payees ?? [];
    return (
        <Autocomplete
            value={value}
            items={payees.map((payee) => payee.name)}
            filter={null}
            open={open}
            onOpenChange={setOpen}
            openOnInputClick
            onValueChange={(merchant) =>
                onChange({
                    merchant,
                    payeeId:
                        payees.find((payee) => payee.name === merchant)?.id ??
                        (merchant === value ? (payeeId ?? null) : null),
                })
            }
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
                        className="text-kumo-subtle px-3 py-2 text-sm"
                    >
                        Loading payees…
                    </p>
                )}
                {query.error && (
                    <p
                        role="status"
                        className="text-kumo-subtle px-3 py-2 text-sm"
                    >
                        Suggestions are unavailable. You can still enter a payee
                        name.
                    </p>
                )}
                {!query.isFetching && !query.error && !payees.length && (
                    <p className="text-kumo-subtle px-3 py-2 text-sm">
                        {value.trim()
                            ? "This payee will be added when you save your budget."
                            : "Enter a name to add your first payee."}
                    </p>
                )}
                {query.data?.pagination.hasMore && (
                    <p className="text-kumo-subtle px-3 py-2 text-xs">
                        Keep typing to narrow the matches.
                    </p>
                )}
            </AutocompletePopup>
        </Autocomplete>
    );
}
