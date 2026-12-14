import { afterEach, describe, expect, it, vi } from "vitest";

import {
    initialTransactionFilters,
    transactionFilterUrl,
} from "../../app/components/wealth/transactions/filters/state";
import { transactionDescription } from "../../app/components/wealth/transactions/table/merchant";

afterEach(() => vi.useRealTimers());

describe("transaction page selections", () => {
    it("preserves repeated categories, legacy accounts and explicit all-history links", () => {
        const params = new URLSearchParams({
            account: "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
            range: "all",
            page: "3",
            limit: "50",
            search: "Coffee",
        });
        params.append("accounts", "account_01ARZ3NDEKTSV4RRFFQ69G5FA1");
        params.append("categories", "Food, drink");
        params.append("categories", "Housing & bills");
        const state = initialTransactionFilters(params);
        expect(state).toMatchObject({
            account: "",
            accounts: [
                "account_01ARZ3NDEKTSV4RRFFQ69G5FA1",
                "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
            ],
            categories: ["Food, drink", "Housing & bills"],
            from: "",
            to: "",
            page: 3,
            limit: 50,
        });
        const saved = new URL(transactionFilterUrl(state), "https://stash.test")
            .searchParams;
        expect(saved.get("range")).toBe("all");
        expect(saved.getAll("accounts")).toEqual([
            "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
            "account_01ARZ3NDEKTSV4RRFFQ69G5FA1",
        ]);
        expect(saved.getAll("categories")).toEqual([
            "Food, drink",
            "Housing & bills",
        ]);
        expect(saved.get("account")).toBeNull();
        expect(saved.get("search")).toBe("Coffee");
    });

    it("keeps exact linked dates instead of replacing them with the default rolling period", () => {
        const state = initialTransactionFilters(
            new URLSearchParams({ from: "2026-10-01", to: "2026-10-09" }),
        );
        expect(state.from).toBe("2026-10-01");
        expect(state.to).toBe("2026-10-09");
        expect(
            new URL(
                transactionFilterUrl(state),
                "https://stash.test",
            ).searchParams.get("range"),
        ).toBeNull();
    });

    it("starts fresh visits with thirty days and resolves a requested rolling preset", () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-10-10T06:30:00Z"));
        const initial = initialTransactionFilters(new URLSearchParams());
        expect(Date.parse(initial.to) - Date.parse(initial.from)).toBe(
            30 * 86400000,
        );
        const weekly = initialTransactionFilters(
            new URLSearchParams({ range: "7d" }),
        );
        expect(Date.parse(weekly.to) - Date.parse(weekly.from)).toBe(
            7 * 86400000,
        );
        expect(
            new URL(
                transactionFilterUrl(weekly),
                "https://stash.test",
            ).searchParams.get("range"),
        ).toBe("7d");
    });
});

describe("bank description display", () => {
    it.each([
        "- pending - Store -",
        "PENDING - Store",
        "-pending- Store",
        "pending Store",
    ])("removes the bank marker in %s", (description) => {
        expect(transactionDescription(description)).toBe("Store");
    });
    it("preserves pending within a merchant name and normalises repeated spaces", () => {
        expect(transactionDescription("The  Pending  Store")).toBe(
            "The Pending Store",
        );
    });
});
