import { cashFlowFilters } from "@repo/database/transactions/cash-flow";
import {
    matchesTransactionDate,
    selectedAccounts,
    transactionQueryInput,
    transactionQueryParams,
} from "@repo/database/transactions/filters";
import { describe, expect, it } from "vitest";

import { presetRange, rangeInput } from "./date-range";
import { transactionFilters } from "./schemas";

describe("transaction filter contract", () => {
    it("round-trips repeated selections, commas and legacy account links", () => {
        const filters = {
            accounts: [
                "account_01ARZ3NDEKTSV4RRFFQ69G5FA1",
                "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
                "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
            ],
            categories: ["Food, drink", "Housing & bills"],
            search: "Coffee",
            from: "",
            to: "",
        };
        const parsed = transactionFilters.parse(
            transactionQueryInput(transactionQueryParams(filters)),
        );
        expect(parsed.accounts).toEqual([
            "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
            "account_01ARZ3NDEKTSV4RRFFQ69G5FA1",
        ]);
        expect(parsed.categories).toEqual(filters.categories);
        expect(selectedAccounts({ ...parsed, account: "legacy" })).toEqual([
            "account_01ARZ3NDEKTSV4RRFFQ69G5FA0",
            "account_01ARZ3NDEKTSV4RRFFQ69G5FA1",
            "legacy",
        ]);
    });
    it("validates dates, exact instants, selection sizes and chronology", () => {
        for (const invalid of [
            { accounts: Array(101).fill("a") },
            { categories: [""] },
            { from: "2026-02-30" },
            { from: "2026-10-10T13:00" },
            { from: "2026-10-10T10:00:00Z", to: "2026-10-10T12:00:00+08:00" },
        ])
            expect(transactionFilters.safeParse(invalid).success).toBe(false);
        expect(
            cashFlowFilters.safeParse(
                presetRange("12m", new Date("2026-10-10T04:00:00Z")),
            ).success,
        ).toBe(false); // UI metadata is not an API filter.
        const { preset: _, ...range } = presetRange(
            "12m",
            new Date("2026-10-10T04:00:00Z"),
        );
        expect(cashFlowFilters.safeParse(range).success).toBe(true);
    });
    it("compares zoned timestamps precisely and date-only records by Perth calendar day", () => {
        const range = {
            from: "2026-10-09T06:30:00Z",
            to: "2026-10-10T06:30:00Z",
        };
        expect(matchesTransactionDate("2026-10-09T14:29:59+08:00", range)).toBe(
            false,
        );
        expect(matchesTransactionDate("2026-10-09T14:30:00+08:00", range)).toBe(
            true,
        );
        expect(matchesTransactionDate("2026-10-10T06:30:01Z", range)).toBe(
            false,
        );
        expect(matchesTransactionDate("2026-10-09", range)).toBe(true);
        expect(matchesTransactionDate("2026-10-08", range)).toBe(false);
        expect(matchesTransactionDate(null, range)).toBe(false);
        expect(
            matchesTransactionDate("2026-10-09T17:00:00Z", {
                from: "2026-10-10",
                to: "2026-10-10",
            }),
        ).toBe(true);
    });
    it("resolves rolling presets and clamps months, including leap years", () => {
        const now = new Date("2026-10-10T06:30:43Z");
        expect(presetRange("24h", now)).toMatchObject({
            from: "2026-10-09T06:30:00.000Z",
            to: "2026-10-10T06:30:00.000Z",
        });
        for (const days of [7, 14, 30] as const)
            expect(
                Date.parse(presetRange(`${days}d`, now).to) -
                    Date.parse(presetRange(`${days}d`, now).from),
            ).toBe(days * 86400000);
        expect(presetRange("3m", new Date("2026-05-31T06:00:00Z")).from).toBe(
            "2026-02-28T06:00:00.000Z",
        );
        expect(presetRange("12m", new Date("2024-02-29T06:00:00Z")).from).toBe(
            "2023-02-28T06:00:00.000Z",
        );
        expect(rangeInput("2026-10-10T06:30:00Z")).toBe("2026-10-10T14:30");
    });
});
