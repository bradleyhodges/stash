"use client";

import {
    billTransactionKey,
    type TransactionIdentity,
} from "@repo/database/budget-matching/types";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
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
            <h3 id={`${id}-title`} className="font-medium text-sm">
                Previously selected payments
            </h3>
            <p className="text-kumo-subtle text-xs">
                Untick a payment to remove it from this rule.
            </p>
            <div
                className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-kumo-line"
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
                            className="flex min-h-16 cursor-pointer items-center gap-3 border-kumo-line/60 border-b px-3 py-3 last:border-b-0 hover:bg-kumo-tint/40"
                        >
                            <Checkbox
                                id={`${id}-${index}`}
                                checked={checked}
                                disabled={!checked && selected.length >= 50}
                                aria-label={`Select ${unavailable ? "unavailable" : "saved"} payment ${index + 1}`}
                                onCheckedChange={(value) =>
                                    onToggle(identity, value === true)
                                }
                            />
                            <span className="min-w-0 text-sm">
                                {pending
                                    ? "Loading selected payment…"
                                    : unavailable
                                      ? "Payment unavailable"
                                      : "Payment details could not be loaded"}
                                {unavailable && (
                                    <span className="mt-1 block text-kumo-subtle text-xs">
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
