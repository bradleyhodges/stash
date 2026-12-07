"use client";

import type { RentalPaymentStatus } from "@repo/database/income/rental-payments";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { Timestamp } from "@repo/design-system/components/time";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { dateLabel, money } from "@/lib/wealth/format";
import { TextLink } from "../../wealth/shared/text-link";

const RENTAL_IDS_PER_REQUEST = 50;
const RENTAL_PAYMENT_STALE_TIME_MS = 30_000;

interface RentalPaymentResult {
    timezone: string;
    statuses: RentalPaymentStatus[];
}

/**
 * Loads visible rental statuses in bounded batches with one cancellation signal.
 *
 * @param ids - The public IDs for the currently visible rental agreements.
 *
 * @returns The query for the merged statuses and reporting time zone.
 */
export const useRentalPayments = (
    ids: string[],
): UseQueryResult<RentalPaymentResult> => {
    const selected = [...new Set(ids)].sort();

    return useQuery({
        queryKey: ["income", "rental-payments", selected.join(",")],
        queryFn: async ({ signal }) => {
            const statuses: RentalPaymentStatus[] = [];
            let timezone: string | undefined;

            // Keep each URL short and stop before starting another batch if a request fails
            for (
                let start = 0;
                start < selected.length;
                start += RENTAL_IDS_PER_REQUEST
            ) {
                const batch = selected
                    .slice(start, start + RENTAL_IDS_PER_REQUEST)
                    .join(",");
                const response = await fetch(
                    `/api/income/rental-payments?ids=${encodeURIComponent(batch)}`,
                    { signal, cache: "no-store" },
                );
                if (!response.ok)
                    throw new Error("Rent payment status could not be loaded.");

                const body: RentalPaymentResult = await response.json();
                timezone ??= body.timezone;
                statuses.push(...body.statuses);
            }

            if (timezone === undefined)
                throw new Error("Choose a rental agreement to load payments.");

            return { timezone, statuses };
        },
        enabled: ids.length > 0,
        staleTime: RENTAL_PAYMENT_STALE_TIME_MS,
        retry: false,
    });
};

/** Choose the agreement summary in the same order that a payment needs attention. */
const rentalPaymentSummary = (status: RentalPaymentStatus): string => {
    if (status.status === "review") return "Matched payments need review";
    if (status.status === "overdue")
        return `${money(status.overdue, status.currency)} overdue`;
    if (status.outstanding > 0)
        return `${money(status.outstanding, status.currency)} due today`;

    return status.dueCount ? "Scheduled rent covered" : "No rent due yet";
};

/** Show how the matched receipts cover this agreement's scheduled rent. */
export const RentalPaymentDetails = ({
    status,
    timezone,
}: {
    status: RentalPaymentStatus;
    timezone: string;
}): React.JSX.Element => {
    if (status.status === "setup_required")
        return (
            <p className="mt-2 text-xs text-kumo-subtle">
                Edit this agreement to choose a payment source and start
                tracking rent.
            </p>
        );

    return (
        <details className="mt-2 text-xs">
            <summary className="cursor-pointer rounded-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
                {rentalPaymentSummary(status)}
            </summary>

            <div className="mt-2 space-y-2 text-kumo-subtle">
                {status.reviewReason && (
                    <p>
                        {status.reviewReason} Missed-rent notifications are
                        paused until this can be checked.
                    </p>
                )}

                <p>
                    Tracking from {dateLabel(status.trackingFrom)} through{" "}
                    {dateLabel(status.checkedThrough)} ({timezone}).{" "}
                    {status.provider === "stripe" ? "Stripe" : "Bank"} payments
                    received from {dateLabel(status.paymentsFrom)} are included.
                    Earlier receipts are excluded; edit the payment start date
                    to include rent paid in advance.
                </p>

                <p>
                    {money(status.received, status.currency)} matched against{" "}
                    {money(status.expected, status.currency)} scheduled.
                    Payments cover the oldest due rent first; refunds and
                    reversals reduce coverage. Processing fees do not reduce
                    rent paid.
                </p>

                {status.lastSyncedAt && (
                    <p>
                        Oldest completed source sync:{" "}
                        <Timestamp
                            value={status.lastSyncedAt}
                            preset="dateTime"
                            zone={timezone}
                            showZone={false}
                        />{" "}
                        ({timezone}). Reminders require a completed sync today,
                        within the last 24 hours.
                    </p>
                )}

                {status.oldestUnpaidDue && (
                    <p>
                        Oldest unpaid due date:{" "}
                        {dateLabel(status.oldestUnpaidDue)}.
                    </p>
                )}

                {status.unassignedReversals > 0 && (
                    <p>
                        {status.unassignedReversals} Stripe reversal(s) in the
                        same payment source need attribution before coverage can
                        be confirmed.
                    </p>
                )}

                {status.payments.length ? (
                    <ul
                        className="space-y-1"
                        aria-label="Matched rent payments"
                    >
                        {status.payments.map((payment) => (
                            <li
                                key={`${payment.source.provider}:${payment.source.connectionId}:${payment.source.transactionId}`}
                            >
                                <span className="tabular-nums">
                                    {dateLabel(payment.date)} ·{" "}
                                    {payment.amount === null
                                        ? "Amount unavailable"
                                        : money(
                                              payment.amount,
                                              status.currency,
                                          )}
                                </span>

                                {payment.description && (
                                    <span className="block wrap-break-word">
                                        {payment.description}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p>
                        No settled payments have been matched in this tracking
                        period.
                    </p>
                )}

                {status.paymentCount > status.payments.length && (
                    <p>
                        Showing the latest {status.payments.length} of{" "}
                        {status.paymentCount} matched payments. Totals include
                        every payment in the tracking period.
                    </p>
                )}

                <p>
                    Based on saved transactions. Pending payments, missing
                    history and delayed feeds may change this result. Unmatched
                    reversals need a matching rule or receipt assignment.
                </p>

                <TextLink href="/income?section=receipts">
                    Review received payments
                </TextLink>
            </div>
        </details>
    );
};

/** Surfaces a rental payment load failure while giving the user a retry action. */
export const RentalPaymentLoadState = ({
    error,
    retry,
}: {
    error: Error | null;
    retry: () => void;
}): ReactElement => {
    return (
        <p className="text-sm text-kumo-subtle">
            {error ? (
                <>
                    Rent payment status could not be loaded.{" "}
                    <Button variant="ghost" onClick={retry}>
                        Retry
                    </Button>
                </>
            ) : (
                "Checking matched rent payments…"
            )}
        </p>
    );
};
