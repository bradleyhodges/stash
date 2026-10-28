"use client";

import {
    billTransactionKey,
    type TransactionIdentity,
} from "@repo/database/budget-matching/types";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import { IconTags } from "@tabler/icons-react";
import { useId } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { PaymentChoice } from "./payment-choice";

export function SelectedPayments({
    identities,
    rows,
    selected,
    pending,
    error,
    onRetry,
    onToggle,
}: {
    identities: TransactionIdentity[];
    rows: Map<string, Transaction>;
    selected: TransactionIdentity[];
    pending: boolean;
    error: Error | null;
    onRetry: () => void;
    onToggle: (
        identity: TransactionIdentity,
        checked: boolean,
        row?: Transaction,
    ) => void;
}) {
    const id = useId();
    if (!identities.length) return null;
    const selectedKeys = new Set(selected.map(billTransactionKey));

    return (
        <section aria-labelledby={`${id}-title`} className="space-y-2">
            <h3
                id={`${id}-title`}
                className="flex flex-row items-center gap-1 text-sm! font-semibold text-[#32373d]"
            >
                <IconTags stroke={2} className="size-5" />
                <span>Previously selected payments</span>
            </h3>

            <div
                className="border-kumo-line max-h-64 overflow-y-auto overscroll-contain rounded-lg border"
                aria-busy={pending}
            >
                {identities.map((identity, index) => {
                    const key = billTransactionKey(identity);
                    const row = rows.get(key);
                    const checked = selectedKeys.has(key);

                    if (row)
                        return (
                            <PaymentChoice
                                key={key}
                                row={row}
                                checked={checked}
                                disabled={!checked && selected.length >= 50}
                                onCheckedChange={(value) =>
                                    onToggle(identity, value, row)
                                }
                            />
                        );
                    const unavailable = !pending && !error;

                    return (
                        <label
                            key={key}
                            htmlFor={`${id}-${index}`}
                            className={cn(
                                "border-kumo-line/60 hover:bg-kumo-tint/40 flex cursor-pointer items-center gap-3 border-b px-6 py-3 last:border-b-0",
                            )}
                        >
                            <Checkbox
                                id={`${id}-${index}`}
                                checked={checked}
                                aria-label={`Select unavailable payment ${index + 1}`}
                                disabled={
                                    pending ||
                                    (!checked && selected.length >= 50)
                                }
                                onCheckedChange={(value) =>
                                    onToggle(identity, value === true)
                                }
                            />
                            <span className="min-w-0 text-sm">
                                {pending ? (
                                    <p
                                        className="text-kumo-subtle flex size-full flex-row justify-center gap-1 text-sm font-semibold"
                                        role="status"
                                    >
                                        <Spinner className="text-kumo-subtle size-4" />
                                        Loading selected payment details…
                                    </p>
                                ) : unavailable ? (
                                    "Payment unavailable"
                                ) : (
                                    "Payment details could not be loaded"
                                )}
                                {unavailable && (
                                    <span className="text-kumo-subtle mt-1 block text-xs">
                                        This payment is no longer available.
                                        Deselect it to remove it from this rule.
                                    </span>
                                )}
                            </span>
                        </label>
                    );
                })}
            </div>

            {error && (
                <div className="space-y-2">
                    <p role="alert" className="text-destructive text-sm">
                        {error.message}
                    </p>
                    <Button variant="secondary" onClick={onRetry}>
                        Retry selected payments
                    </Button>
                </div>
            )}
        </section>
    );
}
