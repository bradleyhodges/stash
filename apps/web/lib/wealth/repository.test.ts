import { decimalUnits } from "@repo/database/decimal";
import { fromMinorUnits } from "@repo/database/money";
import { calculateWealthSummary } from "@repo/database/wealth/summary";
import { describe, expect, it } from "vitest";

import type { BankAccount, Liability } from "./types";

const now = new Date("2026-10-09T12:00:00Z");
const account = (
    id: string,
    balance: number | null,
    currency = "AUD",
): BankAccount => ({
    id,
    name: id,
    number: null,
    type: "bank",
    currency,
    balance,
    institution: null,
    freshness: "fresh",
    observedAt: now.toISOString(),
});
const debt = (
    id: string,
    linkedAccountId: string | null,
    effectiveBalance: number | null,
): Liability => ({
    id,
    name: id,
    type: "credit",
    currency: "AUD",
    startBalance: 100,
    currentBalance: 100,
    interestRate: 0,
    minimumPayment: 0,
    frequency: "month",
    linkedAccountId,
    balanceSource: "bank",
    effectiveBalance,
    bankFreshness: "fresh",
    bankObservedAt: now.toISOString(),
});
const empty = {
    assets: [],
    accounts: [],
    liabilities: [],
    holdings: [],
    superAccounts: [],
};
describe("repository financial calculations", () => {
    it("keeps decimal comparisons exact at the eight-place trade boundary", () => {
        expect(decimalUnits(1e-8)).toBe(1n);
        expect(decimalUnits("1000000000000.01", 2)).toBe(100000000000001n);
        expect(() => decimalUnits(1e-9)).toThrow();
    });
    it("honours ISO exponents without guessing unknown values", () => {
        expect(fromMinorUnits(1234, "JPY")).toBe(1234);
        expect(fromMinorUnits(1234, "KWD")).toBe(1.234);
        expect(fromMinorUnits(1234, "CLF")).toBe(0.1234);
        expect(fromMinorUnits(1234, "XCG")).toBe(12.34);
        expect(fromMinorUnits(100, "XXX")).toBeNull();
        expect(fromMinorUnits(0.5, "AUD")).toBeNull();
        expect(fromMinorUnits(Number.MAX_SAFE_INTEGER + 1, "AUD")).toBeNull();
    });
    it("avoids binary rounding noise and double-counting linked bank debt", () => {
        const result = calculateWealthSummary(
            {
                ...empty,
                accounts: [
                    account("cash", 0.1),
                    account("cash2", 0.2),
                    account("credit", -100),
                ],
                liabilities: [debt("debt", "credit", 100)],
            },
            now,
        );
        expect(result.assets).toBe(0.3);
        expect(result.liabilities).toBe(100);
        expect(result.netWorth).toBe(-99.7);
    });
    it("includes bank overpayments once and excludes unsupported currencies", () => {
        const result = calculateWealthSummary(
            {
                ...empty,
                accounts: [
                    account("credit", 25),
                    account("foreign", 300, "USD"),
                ],
                liabilities: [debt("debt", "credit", 0)],
            },
            now,
        );
        expect(result.assets).toBe(25);
        expect(result.excludedCurrencies).toEqual(["USD"]);
    });
    it("marks missing linked balances incomplete without substituting manual amounts", () => {
        const result = calculateWealthSummary(
            {
                ...empty,
                accounts: [account("credit", null)],
                liabilities: [debt("debt", "credit", null)],
            },
            now,
        );
        expect(result.liabilities).toBe(0);
        expect(result.missingBalances).toBe(1);
        expect(result.incomplete).toBe(true);
    });
    it("uses calendar-day valuation cutoffs and exact holding products", () => {
        const result = calculateWealthSummary(
            {
                ...empty,
                holdings: [
                    {
                        id: "h",
                        symbol: "H",
                        name: "H",
                        type: "share",
                        currency: "AUD",
                        units: 0.3,
                        currentPrice: 0.1,
                        priceDate: "2026-10-02",
                    },
                ],
            },
            now,
        );
        expect(result.assets).toBe(0.03);
        expect(result.incomplete).toBe(false);
    });
});
