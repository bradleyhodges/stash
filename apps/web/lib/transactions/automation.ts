import { recurrenceBetween } from "@repo/database/budget/recurrence";
import { recurringSchedule } from "@repo/database/budget/schedule";
import { transactionIdentity } from "@repo/database/budget-matching/matcher";
import {
    MAX_RECURRING_PAYMENT_SEEDS,
    type RecurringSuggestionWithEvidence,
} from "@repo/database/transactions/types";
import { recordLink } from "@repo/shared/records/links";
import { median } from "simple-statistics";

import type { Budget, Frequency } from "../wealth/types";
import type { Transaction } from "./types";

const DAY = 86_400_000;
const stamp = (day: string) => Date.parse(`${day.slice(0, 10)}T12:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

/** Keep the original calendar anchor, including month-end, across leap years. */
export function occurrenceDate(
    anchor: string,
    frequency: Frequency,
    index: number,
): string {
    const original = new Date(stamp(anchor));
    if (
        !Number.isFinite(original.getTime()) ||
        !Number.isInteger(index) ||
        index < 0
    )
        throw new Error("Invalid recurrence");
    if (frequency === "week" || frequency === "fortnight")
        return iso(
            new Date(
                original.getTime() +
                    DAY * index * (frequency === "week" ? 7 : 14),
            ),
        );
    const step =
        frequency === "month"
            ? 1
            : frequency === "two-months"
              ? 2
              : frequency === "quarter"
                ? 3
                : 12;
    const target = new Date(
        Date.UTC(
            original.getUTCFullYear(),
            original.getUTCMonth() + step * index,
            1,
            12,
        ),
    );
    const last = new Date(
        Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    const originalLast = new Date(
        Date.UTC(original.getUTCFullYear(), original.getUTCMonth() + 1, 0),
    ).getUTCDate();
    target.setUTCDate(
        original.getUTCDate() === originalLast
            ? last
            : Math.min(original.getUTCDate(), last),
    );

    return iso(target);
}

/** A bounded calendar projection, not an instruction to move money. */
export function budgetOccurrences(budgets: Budget[], from: string, to: string) {
    const result: { id: string; date: string; budget: Budget }[] = [];
    for (const budget of budgets) {
        const schedule = recurringSchedule(budget.nextDue, budget.frequency);
        if (schedule.kind === "monthly") {
            const anchor = new Date(`${budget.nextDue}T00:00:00Z`);
            const last = new Date(
                Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0),
            ).getUTCDate();
            if (anchor.getUTCDate() === last) schedule.days = [31];
        }
        for (const date of recurrenceBetween(schedule, from, to, budget))
            result.push({ id: `${budget.id}:${date}`, date, budget });
    }

    return result.sort((a, b) => a.date.localeCompare(b.date));
}

export { applyRules } from "@repo/database/transactions/classification";

/** Conservative suggestions require three settled, similarly sized payments.
 * Merchant, account, direction and currency remain distinct. No automatic acceptance.
 */
export function detectRecurring(
    transactions: Transaction[],
    today: string,
): RecurringSuggestionWithEvidence[] {
    const groups = new Map<string, Transaction[]>();
    for (const transaction of transactions) {
        if (
            transaction.status !== "posted" ||
            transaction.isTransfer ||
            !transaction.amount ||
            !Number.isFinite(transaction.amount) ||
            !transaction.date ||
            !Number.isFinite(stamp(transaction.date))
        )
            continue;
        const name = (transaction.merchant || transaction.description)
            .toLowerCase()
            .replace(/\b\d{4,}\b/g, "")
            .replace(/\s+/g, " ")
            .trim();
        if (name.length < 3) continue;
        const key = JSON.stringify([
            transaction.connectionId,
            transaction.accountId,
            transaction.currency,
            transaction.amount > 0,
            transaction.merchantId || name,
        ]);
        groups.set(key, [...(groups.get(key) ?? []), transaction]);
    }
    const result: RecurringSuggestionWithEvidence[] = [];
    for (const [key, entries] of groups) {
        const chronological = entries.sort((a, b) =>
            (a.date ?? "").localeCompare(b.date ?? ""),
        );
        // Income terms must be derived from the same bounded evidence verified on save.
        const ordered =
            (chronological[0]?.amount ?? 0) > 0
                ? chronological.slice(-MAX_RECURRING_PAYMENT_SEEDS)
                : chronological;
        if (ordered.length < 3) continue;
        const dates = ordered.map((row) => row.date?.slice(0, 10) ?? "");
        if (new Set(dates).size !== dates.length) continue;
        const intervals = dates
            .slice(1)
            .map((date, i) =>
                Math.round((stamp(date) - stamp(dates[i])) / DAY),
            );
        const interval = median(intervals);
        const cadence = (
            [
                [7, 2, "week"],
                [14, 3, "fortnight"],
                [30.4, 5, "month"],
                [60.9, 5, "two-months"],
                [91.3, 8, "quarter"],
                [365.25, 10, "year"],
            ] as const
        ).find(([days, tolerance]) =>
            intervals.every((value) => Math.abs(value - days) <= tolerance),
        );
        if (!cadence) continue;
        const amount = median(ordered.map((row) => Math.abs(row.amount ?? 0)));
        // Budget entries currently store cents. Do not round a more precise
        // observed payment into a different amount when proposing a budget.
        if (
            ordered.some(
                (row) =>
                    Number(Math.abs(row.amount ?? 0).toFixed(2)) !==
                    Math.abs(row.amount ?? 0),
            )
        )
            continue;
        if (
            ordered.some(
                (row) =>
                    Math.abs(Math.abs(row.amount ?? 0) - amount) >
                    Math.max(1, amount * 0.1),
            )
        )
            continue;
        const last = ordered[ordered.length - 1];
        const lastDate = dates[dates.length - 1];
        if ((stamp(today) - stamp(lastDate)) / DAY > interval * 2.5) continue;
        let nextDue = occurrenceDate(lastDate, cadence[2], 1);
        for (let i = 2; nextDue < today && i < 20; i++)
            nextDue = occurrenceDate(lastDate, cadence[2], i);
        result.push({
            key,
            name: last.merchant || last.description,
            accountName: last.accountName,
            accountLogo: last.accountLogo,
            accountId: last.accountId,
            links: { account: recordLink("account", last.accountId) },
            direction: (last.amount ?? 0) > 0 ? "income" : "expense",
            currency: last.currency,
            amount: Math.round(amount * 100) / 100,
            frequency: cadence[2],
            nextDue,
            occurrences: ordered.length,
            firstDate: dates[0],
            lastDate,
            confidence: ordered.length >= 5 ? "high" : "medium",
            seedTransactions: ordered
                .slice(-MAX_RECURRING_PAYMENT_SEEDS)
                .map(transactionIdentity),
        });
    }

    return result.sort((a, b) => a.nextDue.localeCompare(b.nextDue));
}
