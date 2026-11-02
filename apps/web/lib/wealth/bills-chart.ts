import { planOccurrences } from "@repo/database/budget/schedule";
import type { PlanEntry } from "@repo/database/budget/types";

export interface BillsCashflowMonth {
    month: string;
    label: string;
    period: "past" | "current" | "upcoming";
    income: number;
    outgoings: number;
    payments: number;
}

const monthLabel = new Intl.DateTimeFormat("en-AU", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
});

/** Totals dated schedules without extending them before their recorded anchor. */
export function billsCashflowMonths(
    entries: PlanEntry[],
    asOf: string,
    currency: string,
): BillsCashflowMonth[] {
    const current = new Date(`${asOf}T00:00:00Z`);
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(asOf) ||
        !Number.isFinite(+current) ||
        current.toISOString().slice(0, 10) !== asOf
    )
        throw new RangeError("Choose a valid cashflow date");

    const selected = entries.filter(
        (entry) => entry.currency.toUpperCase() === currency.toUpperCase(),
    );

    return Array.from({ length: 16 }, (_, index) => {
        const offset = index - 3;
        const start = new Date(
            Date.UTC(
                current.getUTCFullYear(),
                current.getUTCMonth() + offset,
                1,
            ),
        );
        const end = new Date(
            Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
        );
        // The schedule engine limits each request to a year; monthly windows also preserve calendar totals.
        const occurrences = planOccurrences(
            selected,
            start.toISOString().slice(0, 10),
            end.toISOString().slice(0, 10),
        );
        let incomeCents = 0;
        let outgoingCents = 0;
        for (const { entry } of occurrences) {
            const cents = Math.round(entry.amount * 100);
            if (entry.direction === "income") incomeCents += cents;
            else outgoingCents += cents;
        }

        return {
            month: start.toISOString().slice(0, 7),
            label: monthLabel.format(start),
            period: offset < 0 ? "past" : offset === 0 ? "current" : "upcoming",
            income: incomeCents / 100,
            outgoings: outgoingCents / 100,
            payments: occurrences.length,
        };
    });
}
