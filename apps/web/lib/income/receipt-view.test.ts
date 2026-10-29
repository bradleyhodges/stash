import { describe, expect, it } from "vitest";

import { filterReceipts, receiptKey, receiptPeriod } from "./receipt-view";
import type { IncomeReceipt } from "./types";

const receipt = (overrides: Partial<IncomeReceipt> = {}): IncomeReceipt => ({
    source: {
        provider: "stripe",
        connectionId: "connection",
        transactionId: "receipt",
    },
    accountName: "Rent payments",
    date: "2026-10-09",
    description: "Weekly rent",
    customerId: "cus_rent",
    metadata: {},
    currency: "AUD",
    amount: 550,
    fee: 10,
    net: 540,
    kind: "income",
    observedAt: "2026-10-09",
    classification: "unassigned",
    target: null,
    targetName: null,
    matchingRuleIds: [],
    ...overrides,
});
describe("receipt periods", () => {
    it("uses inclusive calendar dates through month and year boundaries", () => {
        expect(receiptPeriod("month", "2026-10-09")).toEqual({
            from: "2026-10-01",
            to: "2026-10-09",
        });
        expect(receiptPeriod("previous-month", "2026-01-31")).toEqual({
            from: "2025-12-01",
            to: "2025-12-31",
        });
        expect(receiptPeriod("previous-month", "2024-03-31")).toEqual({
            from: "2024-02-01",
            to: "2024-02-29",
        });
        expect(receiptPeriod("previous-month", "2026-03-31")).toEqual({
            from: "2026-02-01",
            to: "2026-02-28",
        });
    });
    it("includes exactly 90 dates across daylight saving and leap days", () => {
        for (const end of ["2024-03-31", "2026-10-09", "2026-01-01"]) {
            const range = receiptPeriod("90-days", end);
            expect(
                (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 +
                    1,
            ).toBe(90);
        }
    });
});
describe("receipt review", () => {
    const records = [
        "unassigned",
        "ambiguous",
        "manual",
        "automatic",
        "ignored",
        "transfer",
    ].map((classification) =>
        receipt({
            classification: classification as IncomeReceipt["classification"],
        }),
    );
    it("distinguishes unresolved receipts from matched, ignored and transfer receipts", () => {
        expect(
            filterReceipts(records, "", "review").map(
                (row) => row.classification,
            ),
        ).toEqual(["unassigned", "ambiguous"]);
        expect(
            filterReceipts(records, "", "matched").map(
                (row) => row.classification,
            ),
        ).toEqual(["manual", "automatic"]);
        expect(filterReceipts(records, "", "all")).toHaveLength(6);
    });
    it("searches displayed sources and customer references while combining review filters", () => {
        expect(filterReceipts(records, " CUS_RENT ", "review")).toHaveLength(2);
        expect(filterReceipts(records, "salary", "all")).toHaveLength(0);
        expect(
            filterReceipts(
                [
                    receipt({
                        targetName: "Family home",
                        classification: "manual",
                    }),
                ],
                "family",
                "matched",
            ),
        ).toHaveLength(1);
        expect(records).toHaveLength(6);
    });
    it("does not reuse expanded row state across provider or account identities", () => {
        const bank = receipt({
            source: {
                provider: "bank",
                connectionId: "connection",
                accountId: "a",
                transactionId: "receipt",
            },
        });
        const otherBank = receipt({
            source: { ...bank.source, provider: "bank", accountId: "b" },
        });
        expect(
            new Set([
                receiptKey(receipt()),
                receiptKey(bank),
                receiptKey(otherBank),
            ]).size,
        ).toBe(3);
    });
});
