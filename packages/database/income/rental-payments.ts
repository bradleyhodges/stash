import type {
    IncomeReceipt,
    IncomeSource,
    RentalInput,
} from "@repo/shared/income/types";
import { decimalUnits } from "../decimal";
import { sourceKey } from "./matching";

const MONTH_INTERVALS = { month: 1, "two-months": 2, quarter: 3, year: 12 };

const MILLISECONDS_PER_DAY = 86_400_000;

const MAX_SCHEDULED_PAYMENTS = 10_000;

const RENT_DECIMAL_SCALE = 4;

const RENT_UNITS_PER_MAJOR_UNIT = 10_000;

const PAYMENT_HISTORY_LIMIT = 50;

export interface RentalPaymentStatus {
    rentalId: string;
    provider: "bank" | "stripe" | null;
    currency: string;
    trackingFrom: string;
    paymentsFrom: string;
    reviewReason?: string;
    lastSyncedAt?: string;
    checkedThrough: string;
    status: "setup_required" | "review" | "overdue" | "current";
    expected: number;
    received: number;
    outstanding: number;
    overdue: number;
    oldestUnpaidDue: string | null;
    dueCount: number;
    overdueCount: number;
    unassignedReversals: number;
    paymentCount: number;
    payments: {
        source: IncomeSource;
        date: string;
        amount: number | null;
        description: string;
    }[];
}

/**
 * Projects each scheduled due date from the saved anchor through the requested day.
 *
 * @param rental - The rental agreement and its schedule.
 * @param through - The latest calendar day to consider, inclusive.
 *
 * @returns Due dates between the agreement start and the earlier of the end or requested date.
 *
 * @throws {RangeError} If the schedule exceeds the supported number of occurrences.
 */
export const rentalDueDates = (
    rental: RentalInput,
    through: string,
): string[] => {
    const anchor = new Date(`${rental.nextDue}T00:00:00Z`);
    const ceiling =
        rental.endDate && rental.endDate < through ? rental.endDate : through;
    const dates: string[] = [];

    const { frequency } = rental;
    const dayBased = frequency === "week" || frequency === "fortnight";
    const interval = dayBased
        ? frequency === "week"
            ? 7
            : 14
        : MONTH_INTERVALS[frequency];

    // Count cycles from the original anchor so shortened months cannot move later due dates
    for (let index = 0; index <= MAX_SCHEDULED_PAYMENTS; index++) {
        const next = dayBased
            ? new Date(+anchor + index * interval * MILLISECONDS_PER_DAY)
            : new Date(
                  Date.UTC(
                      anchor.getUTCFullYear(),
                      anchor.getUTCMonth() + index * interval,
                      1,
                  ),
              );

        if (!dayBased) {
            const last = new Date(
                Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
            ).getUTCDate();
            next.setUTCDate(Math.min(anchor.getUTCDate(), last));
        }

        const date = next.toISOString().slice(0, 10);
        if (date > ceiling) return dates;
        if (index === MAX_SCHEDULED_PAYMENTS)
            throw new RangeError(
                "Rental schedule exceeds the supported number of payments",
            );
        if (date >= rental.startDate) dates.push(date);
    }

    return dates;
};

/**
 * Applies settled rent principal to due instalments, oldest first.
 *
 * @param rental - The tracked agreement and its receipt matching identity.
 * @param receipts - Cached payment and reversal records.
 * @param today - The reference date for outstanding and overdue amounts.
 *
 * @returns The reconciliation state and most recent matched payments.
 */
export const reconcileRentalPayments = (
    rental: RentalInput & { id: string },
    receipts: IncomeReceipt[],
    today: string,
): RentalPaymentStatus => {
    const dates = rentalDueDates(rental, today);
    const provider = rental.paymentProvider ?? null;
    const paymentsFrom = rental.paymentStartDate ?? rental.nextDue;

    // Match settled principal and reversals once per source, excluding fees and pre-tracking payments
    const payments = [
        ...new Map(
            receipts
                .filter(
                    (receipt) =>
                        receipt.target?.type === "rental" &&
                        receipt.target.id === rental.id &&
                        (receipt.classification === "manual" ||
                            receipt.classification === "automatic") &&
                        receipt.source.provider === provider &&
                        receipt.currency === rental.currency &&
                        receipt.date >= paymentsFrom &&
                        receipt.date <= today &&
                        receipt.kind !== "fee" &&
                        (!receipt.relatedPaymentDate ||
                            receipt.relatedPaymentDate >= paymentsFrom),
                )
                .map((receipt) => [sourceKey(receipt.source), receipt]),
        ).values(),
    ].sort(
        (a, b) =>
            a.date.localeCompare(b.date) ||
            sourceKey(a.source).localeCompare(sourceKey(b.source)),
    );
    const amount = decimalUnits(rental.amount, RENT_DECIMAL_SCALE);

    // Flag ambiguous reversals for review when they come from a source already paying this rental
    const connections = new Set(
        payments.map((payment) => payment.source.connectionId),
    );
    const unassignedReversals = receipts.filter(
        (receipt) =>
            receipt.source.provider === "stripe" &&
            provider === "stripe" &&
            connections.has(receipt.source.connectionId) &&
            receipt.currency === rental.currency &&
            receipt.date >= paymentsFrom &&
            receipt.date <= today &&
            (receipt.isReversal || receipt.kind === "refund") &&
            (receipt.classification === "unassigned" ||
                receipt.classification === "ambiguous"),
    ).length;

    // Allocate only positive received principal while keeping a signed total for display
    const received = payments.reduce(
        (total, payment) =>
            total + decimalUnits(payment.amount ?? 0, RENT_DECIMAL_SCALE),
        0n,
    );
    let available = received > 0n ? received : 0n;
    let outstanding = 0n;
    let overdue = 0n;
    let overdueCount = 0;
    let oldestUnpaidDue: string | null = null;

    for (const date of dates) {
        // Keep allocation in exact integer units until the final result
        const paid = available < amount ? available : amount;
        available -= paid;
        const remaining = amount - paid;
        outstanding += remaining;
        if (remaining > 0n) oldestUnpaidDue ??= date;
        if (date < today && remaining > 0n) {
            overdue += remaining;
            overdueCount++;
        }
    }

    return {
        rentalId: rental.id,
        provider,
        currency: rental.currency,
        trackingFrom: rental.nextDue,
        paymentsFrom,
        checkedThrough: today,
        status: !provider
            ? "setup_required"
            : payments.some((p) => p.amount === null) || unassignedReversals > 0
              ? "review"
              : overdue > 0n
                ? "overdue"
                : "current",
        expected:
            Number(amount * BigInt(dates.length)) / RENT_UNITS_PER_MAJOR_UNIT,
        received: Number(received) / RENT_UNITS_PER_MAJOR_UNIT,
        outstanding: Number(outstanding) / RENT_UNITS_PER_MAJOR_UNIT,
        overdue: Number(overdue) / RENT_UNITS_PER_MAJOR_UNIT,
        oldestUnpaidDue,
        dueCount: dates.length,
        overdueCount,
        unassignedReversals,
        paymentCount: payments.length,
        payments: payments
            .slice(-PAYMENT_HISTORY_LIMIT)
            .map(({ source, date, amount, description }) => ({
                source,
                date,
                amount,
                description,
            })),
    };
};
