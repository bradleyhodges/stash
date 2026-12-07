import "server-only";

import { collectRows, queryTimeout } from "../query";
import { createDatabaseClient, type DatabaseClient } from "../server";
import { rentalDto } from "./dto";
import { receiptDate } from "./matching";
import { incomeRentalsQuery } from "./queries";
import { incomeContext } from "./read";
import {
    bankCandidates,
    classifyIncomeCandidates,
    type ReceiptQuery,
    stripeCandidates,
} from "./receipts";
import {
    readRentalCoverageSources,
    rentalPaymentCoverage,
} from "./rental-payment-coverage";
import {
    type RentalPaymentStatus,
    reconcileRentalPayments,
} from "./rental-payments";

const DEFAULT_TIME_ZONE = "Australia/Perth";

const MAX_TRACKED_RENTALS = 1_000;

type RentalPaymentReadOptions = {
    now?: Date;
    timezone?: string;
    rentalIds?: string[];
    db?: DatabaseClient;
    signal?: AbortSignal;
};

/**
 * Reconciles cached rent payments for the rental view and notification eligibility.
 *
 * @param user - The owner of the rentals and cached receipts.
 * @param options - The optional rental scope, time zone and database read context.
 *
 * @returns Statuses for active rentals, with a review reason where source coverage is incomplete.
 */
export const readRentalPaymentStatuses = async (
    user: string,
    options: RentalPaymentReadOptions = {},
): Promise<RentalPaymentStatus[]> => {
    const db = options.db ?? (await createDatabaseClient());
    const signal = queryTimeout(options.signal);
    const timezone = options.timezone ?? DEFAULT_TIME_ZONE;
    const today = receiptDate(
        (options.now ?? new Date()).toISOString(),
        timezone,
    );
    if (!today) throw new Error("rental_check_date_invalid");

    // Limit the read to active rental agreements and properties in the caller's scope
    const rows = await collectRows(
        (from, to) =>
            incomeRentalsQuery(db, user, {
                from,
                to,
                active: true,
                activeProperty: true,
                ids: options.rentalIds,
                signal,
            }),
        MAX_TRACKED_RENTALS,
    );
    const rentals = rows.map((row) =>
        rentalDto(row, row.property.name ?? "Property"),
    );

    const configured = rentals.filter(
        (rental) =>
            rental.paymentProvider &&
            (rental.paymentStartDate ?? rental.nextDue) <= today,
    );
    if (!configured.length)
        return rentals.map((rental) =>
            reconcileRentalPayments(rental, [], today),
        );

    // Include the earliest eligible receipt date across all configured rentals
    const from = configured.reduce((date, rental) => {
        const start = rental.paymentStartDate ?? rental.nextDue;

        // biome-ignore lint/complexity/useMathMinMax: The query boundary is an ISO date string.
        return start < date ? start : date;
    }, today);

    const query: ReceiptQuery = {
        from,
        to: today,
        provider: "bank",
        mode: "live",
        page: 1,
        limit: 200,
    };

    // Load only configured providers and check that their caches are complete separately
    const [context, bank, stripe, coverage] = await Promise.all([
        incomeContext(db, user, signal),
        configured.some((rental) => rental.paymentProvider === "bank")
            ? bankCandidates(db, user, query, signal, timezone)
            : [],
        configured.some((rental) => rental.paymentProvider === "stripe")
            ? stripeCandidates(db, user, query, signal, timezone)
            : [],
        readRentalCoverageSources(
            db,
            user,
            new Set(configured.map((rental) => rental.paymentProvider ?? "")),
            signal,
        ),
    ]);

    const receipts = await classifyIncomeCandidates(
        db,
        user,
        [...bank, ...stripe],
        context,
        signal,
    );

    return rentals.map((rental): RentalPaymentStatus => {
        const status = reconcileRentalPayments(rental, receipts, today);
        if (!rental.paymentProvider) return status;

        const source = rentalPaymentCoverage(
            rental,
            receipts,
            context.rules,
            coverage,
            options.now ?? new Date(),
            timezone,
        );

        return source.issue
            ? {
                  ...status,
                  status: "review",
                  reviewReason: source.issue,
              }
            : { ...status, lastSyncedAt: source.lastSyncedAt ?? undefined };
    });
};
