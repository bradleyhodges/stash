import { describe, expect, it } from "vitest";

import {
    applyRules,
    budgetOccurrences,
    detectRecurring,
    occurrenceDate,
} from "./automation";
import type { Transaction, TransactionRule } from "./types";

const transaction = (date: string, amount = -100): Transaction => ({
    id: date,
    connectionId: "01ARZ3NDEKTSV4RRFFQ69G5FA1",
    accountId: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
    accountName: "Everyday",
    merchant: "Electricity Co",
    merchantId: "merchant",
    date,
    description: "ELECTRICITY",
    amount,
    currency: "AUD",
    status: "posted",
    category: "Uncategorised",
    categoryColour: null,
    categoryIcon: null,
    note: "",
    isTransfer: false,
    categorisedBy: "bank",
});
const rule: TransactionRule = {
    id: "1",
    name: "Utilities",
    pattern: "electricity",
    category: "Utilities",
    direction: "expense",
    isTransfer: false,
    enabled: true,
};
describe("calendar recurrence", () => {
    it("keeps month-end and leap-year anchors without accumulating drift", () => {
        expect(occurrenceDate("2026-12-31", "two-months", 1)).toBe(
            "2027-02-28",
        );
        expect(occurrenceDate("2026-12-31", "two-months", 2)).toBe(
            "2027-04-30",
        );
        expect(occurrenceDate("2024-01-31", "month", 1)).toBe("2024-02-29");
        expect(occurrenceDate("2024-01-31", "month", 2)).toBe("2024-03-31");
        expect(occurrenceDate("2024-02-29", "year", 1)).toBe("2025-02-28");
        expect(occurrenceDate("2024-01-30", "month", 2)).toBe("2024-03-30");
    });
    it("projects an old weekly schedule into only the requested month", () => {
        const rows = budgetOccurrences(
            [
                {
                    id: "bill",
                    name: "Rent",
                    amount: 100,
                    currency: "AUD",
                    direction: "expense",
                    frequency: "week",
                    nextDue: "2020-01-01",
                },
            ],
            "2026-10-01",
            "2026-10-31",
        );
        expect(rows.map((row) => row.date)).toEqual([
            "2026-10-07",
            "2026-10-14",
            "2026-10-21",
            "2026-10-28",
        ]);
    });
});
describe("categorisation", () => {
    it("uses first matching direction-aware rule but never overrides a person", () => {
        expect(applyRules(transaction("2026-01-01"), [rule]).category).toBe(
            "Utilities",
        );
        expect(
            applyRules(transaction("2026-01-01", 100), [rule]).category,
        ).toBe("Uncategorised");
        expect(
            applyRules(
                {
                    ...transaction("2026-01-01"),
                    category: "Mine",
                    categorisedBy: "you",
                },
                [rule],
            ).category,
        ).toBe("Mine");
    });
});
describe("recurring suggestions", () => {
    it("ignores nonfinite evidence and uses the median of valid observations", () => {
        const dates = ["2026-08-01", "2026-09-01", "2026-10-01"];
        const valid = dates.map((date, index) =>
            transaction(date, [-99, -100, -101][index]),
        );
        const result = detectRecurring(
            [
                ...valid,
                transaction("2026-07-01", Infinity),
                transaction("2026-06-01", NaN),
            ],
            "2026-10-02",
        );
        expect(result).toHaveLength(1);
        expect(result[0].amount).toBe(100);
        expect(result[0].occurrences).toBe(3);
        expect(detectRecurring([], "2026-10-02")).toEqual([]);
        expect(
            detectRecurring(
                dates.map((date) => transaction(date, -Infinity)),
                "2026-10-02",
            ),
        ).toEqual([]);
    });
    it("recognises payments every two months", () => {
        const result = detectRecurring(
            ["2026-05-31", "2026-07-31", "2026-09-30"].map((date) =>
                transaction(date),
            ),
            "2026-10-13",
        );
        expect(result[0]).toMatchObject({
            frequency: "two-months",
            nextDue: "2026-11-30",
        });
    });
    const rows = ["2026-07-31", "2026-08-31", "2026-09-30"].map((date) =>
        transaction(date),
    );
    it("detects a monthly bill and retains its month-end anchor", () => {
        const result = detectRecurring(rows, "2026-10-09");
        expect(result).toHaveLength(1);
        expect(result[0].nextDue).toBe("2026-10-31");
        expect(result[0].frequency).toBe("month");
        expect(result[0].seedTransactions).toEqual(
            rows.map((row) => ({
                connectionId: row.connectionId,
                accountId: row.accountId,
                transactionId: row.id,
            })),
        );
        expect(result[0]).toMatchObject({
            accountId: "01ARZ3NDEKTSV4RRFFQ69G5FA0",
            links: {
                account: {
                    type: "account",
                    id: "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
                    href: "/accounts/account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
                },
            },
        });
    });
    it("keeps the most recent 50 payment anchors for long-running patterns", () => {
        const history = Array.from({ length: 60 }, (_, index) =>
            transaction(occurrenceDate("2025-08-01", "week", index)),
        );
        const [suggestion] = detectRecurring(history, "2026-09-20");
        expect(suggestion.occurrences).toBe(60);
        expect(suggestion.seedTransactions).toHaveLength(50);
        expect(suggestion.seedTransactions[0].transactionId).toBe(
            history[10].id,
        );
        expect(suggestion.seedTransactions[49].transactionId).toBe(
            history[59].id,
        );
    });
    it("derives recurring income from the same recent payments it sends for verification", () => {
        const history = Array.from({ length: 60 }, (_, index) =>
            transaction(
                occurrenceDate("2025-08-01", "week", index),
                index < 10 ? 200 : 500,
            ),
        );
        const [suggestion] = detectRecurring(history, "2026-09-20");

        expect(suggestion).toMatchObject({
            direction: "income",
            amount: 500,
            occurrences: 50,
            firstDate: history[10].date,
            lastDate: history[59].date,
        });
        expect(suggestion.seedTransactions).toHaveLength(50);
    });
    it("does not mistake irregular shopping, transfers, stale or pending payments for bills", () => {
        expect(
            detectRecurring(
                rows.map((row, i) => ({ ...row, amount: -20 * (i + 1) })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
        expect(
            detectRecurring(
                rows.map((row) => ({ ...row, isTransfer: true })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
        expect(
            detectRecurring(
                rows.map((row) => ({ ...row, status: "pending" })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
        expect(detectRecurring(rows, "2027-10-09")).toHaveLength(0);
    });
    it("keeps accounts, currencies and direction separate", () => {
        expect(
            detectRecurring(
                rows.map((row, i) => ({ ...row, currency: i ? "AUD" : "USD" })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
        expect(
            detectRecurring(
                rows.map((row, i) => ({ ...row, accountId: String(i) })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
        expect(
            detectRecurring(
                rows.map((row, i) => ({ ...row, amount: i ? -100 : 100 })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
    });
    it("does not silently round payments with sub-cent precision into budgets", () => {
        expect(
            detectRecurring(
                rows.map((row) => ({
                    ...row,
                    currency: "KWD",
                    amount: -10.123,
                })),
                "2026-10-09",
            ),
        ).toHaveLength(0);
    });
});
