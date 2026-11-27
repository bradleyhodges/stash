import type {
    IncomeReceipt,
    IncomeSource,
    RentalInput,
} from "@repo/shared/income/types";
import { decimalUnits } from "../decimal";
import { sourceKey } from "./matching";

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

/** Every scheduled cycle from the saved anchor is considered; no rolling lookback loses old arrears. */
export function rentalDueDates(rental: RentalInput, through: string): string[] {
    const anchor = new Date(`${rental.nextDue}T00:00:00Z`);
    const ceiling =
        rental.endDate && rental.endDate < through ? rental.endDate : through;
    const dates: string[] = [];
    const interval =
        rental.frequency === "week"
            ? 7
            : rental.frequency === "fortnight"
              ? 14
              : null;
    const months = { month: 1, "two-months": 2, quarter: 3, year: 12 };
    for (let index = 0; index <= 10000; index++) {
        const next = interval
            ? new Date(+anchor + index * interval * 86_400_000)
            : new Date(
                  Date.UTC(
                      anchor.getUTCFullYear(),
                      anchor.getUTCMonth() +
                          index *
                              months[rental.frequency as keyof typeof months],
                      1,
                  ),
              );
        if (!interval) {
            const last = new Date(
                Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
            ).getUTCDate();
            next.setUTCDate(Math.min(anchor.getUTCDate(), last));
        }
        const date = next.toISOString().slice(0, 10);
        if (date > ceiling) return dates;
        if (index === 10000)
            throw new RangeError(
                "Rental schedule exceeds the supported number of payments",
            );
        if (date >= rental.startDate) dates.push(date);
    }

    return dates;
}

/** Settled principal pays the oldest scheduled rent first; fees never create tenant arrears. */
export function reconcileRentalPayments(
    rental: RentalInput & { id: string },
    receipts: IncomeReceipt[],
    today: string,
): RentalPaymentStatus {
    const dates = rentalDueDates(rental, today);
    const provider = rental.paymentProvider ?? null;
    const paymentsFrom = rental.paymentStartDate ?? rental.nextDue;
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
    const amount = decimalUnits(rental.amount, 4);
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
    const received = payments.reduce(
        (total, payment) => total + decimalUnits(payment.amount ?? 0, 4),
        0n,
    );
    let available = received > 0n ? received : 0n;
    let outstanding = 0n;
    let overdue = 0n;
    let overdueCount = 0;
    let oldestUnpaidDue: string | null = null;
    for (const date of dates) {
        // biome-ignore lint/complexity/useMathMinMax: Both values are exact bigint payment units.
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
        expected: Number(amount * BigInt(dates.length)) / 10000,
        received: Number(received) / 10000,
        outstanding: Number(outstanding) / 10000,
        overdue: Number(overdue) / 10000,
        oldestUnpaidDue,
        dueCount: dates.length,
        overdueCount,
        unassignedReversals,
        paymentCount: payments.length,
        payments: payments
            .slice(-50)
            .map(({ source, date, amount, description }) => ({
                source,
                date,
                amount,
                description,
            })),
    };
}
