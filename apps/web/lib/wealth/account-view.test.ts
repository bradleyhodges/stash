import { describe, expect, it } from "vitest";

import { accountHealth, filterAccounts, groupAccounts } from "./account-view";
import type { BankAccount } from "./types";

const now = Date.parse("2026-10-09T12:00:00Z");
const account = (overrides: Partial<BankAccount> = {}): BankAccount => ({
    id: "1",
    name: "Savings",
    number: null,
    type: "Savings",
    currency: "AUD",
    balance: 0,
    institution: "ANZ",
    freshness: "fresh",
    observedAt: "2026-10-09T00:00:00Z",
    ...overrides,
});

describe("account review", () => {
    it("treats a zero balance as available but honours upstream unavailable status", () => {
        expect(accountHealth(account(), now)).toBe("recent");
        expect(accountHealth(account({ balance: null }), now)).toBe(
            "unavailable",
        );
        expect(accountHealth(account({ freshness: "unavailable" }), now)).toBe(
            "unavailable",
        );
    });
    it("flags stale and invalid observations instead of presenting them as live", () => {
        for (const changes of [
            { observedAt: null },
            { observedAt: "invalid" },
            { observedAt: "2026-10-07T11:59:59Z" },
            { freshness: "stale" },
        ]) {
            expect(accountHealth(account(changes), now)).toBe("older");
        }
        expect(
            accountHealth(account({ observedAt: "2026-10-07T12:00:00Z" }), now),
        ).toBe("recent");
    });
    it("combines search, type and attention filters without mutating source records", () => {
        const records = [
            account(),
            account({
                id: "2",
                name: "Mortgage",
                type: "Loan",
                freshness: "stale",
            }),
            account({
                id: "3",
                institution: "Westpac",
                type: "Loan",
                freshness: "stale",
            }),
        ];
        expect(
            filterAccounts(records, " anz ", "attention", "Loan", now).map(
                (row) => row.id,
            ),
        ).toEqual(["2"]);
        expect(filterAccounts(records, "usd", "all", "", now)).toEqual([]);
        expect(
            filterAccounts(
                [account({ type: "credit-card" })],
                "credit card",
                "all",
                "credit-card",
                now,
            ),
        ).toHaveLength(1);
        expect(records).toHaveLength(3);
    });
    it("groups missing institutions and keeps group ordering stable", () => {
        const records = [
            account({ institution: "Westpac" }),
            account({ institution: null }),
            account({ institution: "" }),
            account(),
        ];
        expect(
            groupAccounts(records).map(([name, rows]) => [name, rows.length]),
        ).toEqual([
            ["ANZ", 1],
            ["Other accounts", 2],
            ["Westpac", 1],
        ]);
        expect(records[0].institution).toBe("Westpac");
    });
});
