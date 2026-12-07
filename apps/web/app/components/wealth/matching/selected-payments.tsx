"use client";

import { Button } from "@repo/design-system/components/button";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Spinner } from "@repo/design-system/components/spinner";
import { cn } from "@repo/design-system/lib/utils";
import {
    billTransactionKey,
    MAX_BILL_MATCHING_PAYMENTS,
    type TransactionIdentity,
} from "@repo/shared/budget-matching/types";
import { IconTags } from "@tabler/icons-react";
import type { JSX } from "react";
import { useId } from "react";
import type { Transaction } from "@/lib/transactions/types";
import { PaymentChoice } from "./payment-choice";

/**
 * Shows chosen payments even when their transaction details are deferred or fail to load.
 *
 * @param props - Saved and selected identities, loaded details and actions for retry or
 *   selection.
 */
export const SelectedPayments = ({
    identities,
    rows,
    selected,
    pending,
    detailsDeferred,
    error,
    onRetry,
    onToggle,
}: {
    identities: TransactionIdentity[];
    rows: Map<string, Transaction>;
    selected: TransactionIdentity[];
    pending: boolean;
    detailsDeferred: boolean;
    error: Error | null;
    onRetry: () => void;
    onToggle: (
        identity: TransactionIdentity,
        checked: boolean,
        row?: Transaction,
    ) => void;
}): JSX.Element | null => {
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
                                disabled={
                                    !checked &&
                                    selected.length >=
                                        MAX_BILL_MATCHING_PAYMENTS
                                }
                                onCheckedChange={(value) =>
                                    onToggle(identity, value, row)
                                }
                            />
                        );
                    const unavailable = !detailsDeferred && !pending && !error;

                    return (
                        <label
                            key={key}
                            htmlFor={`${id}-${index}`}
                            className={cn(
                                "flex cursor-pointer items-center gap-3 border-b border-kumo-line/60 px-6 py-3 last:border-b-0 hover:bg-kumo-tint/40",
                            )}
                        >
                            <Checkbox
                                id={`${id}-${index}`}
                                checked={checked}
                                aria-label={`Select unavailable payment ${index + 1}`}
                                disabled={
                                    pending ||
                                    (!checked &&
                                        selected.length >=
                                            MAX_BILL_MATCHING_PAYMENTS)
                                }
                                onCheckedChange={(value) =>
                                    onToggle(identity, value === true)
                                }
                            />

                            <span className="min-w-0 text-sm">
                                {detailsDeferred ? (
                                    "Details load after reducing the selection"
                                ) : pending ? (
                                    <p
                                        className="flex size-full flex-row justify-center gap-1 text-sm font-semibold text-kumo-subtle"
                                        role="status"
                                    >
                                        <Spinner className="size-4 text-kumo-subtle" />
                                        Loading selected payment details…
                                    </p>
                                ) : unavailable ? (
                                    "Payment unavailable"
                                ) : (
                                    "Payment details could not be loaded"
                                )}

                                {unavailable && (
                                    <span className="mt-1 block text-xs text-kumo-subtle">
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
                    <p role="alert" className="text-sm text-destructive">
                        {error.message}
                    </p>

                    <Button variant="secondary" onClick={onRetry}>
                        Retry selected payments
                    </Button>
                </div>
            )}
        </section>
    );
};
