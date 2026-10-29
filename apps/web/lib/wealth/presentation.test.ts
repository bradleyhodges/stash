import { describe, expect, it } from "vitest";

import {
    budgetGroups,
    budgetOverview,
    goalProgress,
    monthlyAmount,
    snapshotSeries,
} from "./presentation";
import type { Budget, Goal, Snapshot } from "./types";

const budget = (overrides: Partial<Budget> = {}): Budget => ({
    id: "1",
    name: "Rent",
    direction: "expense",
    amount: 120,
    currency: "AUD",
    frequency: "month",
    nextDue: "2026-10-09",
    ...overrides,
});
const goal = (overrides: Partial<Goal> = {}): Goal => ({
    id: "1",
    name: "Deposit",
    currency: "AUD",
    targetAmount: 100,
    savedAmount: 50,
    targetDate: "2026-10-09",
    ...overrides,
});
const snapshot = (
    date: string,
    overrides: Partial<Snapshot> = {},
): Snapshot => ({
    id: date,
    date,
    currency: "AUD",
    assets: 100,
    liabilities: 40,
    super: 20,
    incomplete: false,
    excludedCurrencies: [],
    ...overrides,
});

describe("wealth presentation", () => {
    it("normalises payment frequencies and keeps currencies separate", () => {
        expect(monthlyAmount(budget({ amount: 120, frequency: "year" }))).toBe(
            10,
        );
        expect(monthlyAmount(budget({ amount: 120, frequency: "week" }))).toBe(
            520,
        );
        expect(
            monthlyAmount(budget({ amount: 120, frequency: "fortnight" })),
        ).toBe(260);
        expect(
            monthlyAmount(budget({ amount: 120, frequency: "quarter" })),
        ).toBe(40);
        const groups = budgetGroups([
            budget(),
            budget({ id: "2", currency: "USD" }),
            budget({ id: "3", frequency: "year" }),
            budget({ id: "4" }),
        ]);
        expect(groups.map((group) => [group.key, group.monthly])).toEqual([
            ["month:AUD", 240],
            ["month:USD", 120],
            ["year:AUD", 10],
        ]);
    });
    it("calculates an AUD-only plan and sorts expenses without mutating the input", () => {
        const items = [
            budget(),
            budget({ id: "salary", direction: "income", amount: 1000 }),
            budget({ id: "overseas", amount: 9999, currency: "USD" }),
            budget({ id: "2", amount: 500 }),
        ];
        const result = budgetOverview(items);
        expect(result).toMatchObject({
            income: 1000,
            spending: 620,
            surplus: 380,
            excluded: 1,
        });
        expect(result.expenses.map((item) => item.id)).toEqual(["2", "1"]);
        expect(items.map((item) => item.id)).toEqual([
            "1",
            "salary",
            "overseas",
            "2",
        ]);
    });
    it("uses factual deadline boundaries and caps progress when savings exceed the target", () => {
        expect(goalProgress(goal(), "2026-10-09")).toEqual({
            percent: 50,
            remaining: 50,
            status: "active",
        });
        expect(goalProgress(goal(), "2026-10-10").status).toBe("overdue");
        expect(goalProgress(goal({ savedAmount: 125 }), "2026-10-10")).toEqual({
            percent: 100,
            remaining: 0,
            status: "complete",
        });
        expect(
            goalProgress(goal({ targetDate: null }), "2027-01-01").status,
        ).toBe("active");
        expect(
            goalProgress(goal({ targetAmount: 0 }), "2026-10-09").percent,
        ).toBe(0);
    });
    it("preserves sparse observation dates and excludes unusable snapshots", () => {
        const result = snapshotSeries([
            snapshot("2026-10-09"),
            snapshot("2026-01-01"),
            snapshot("2026-06-01", { incomplete: true }),
            snapshot("2026-07-01", { currency: "USD" }),
            snapshot("invalid"),
            snapshot("2026-09-01", { assets: 0, super: 0, liabilities: 20 }),
        ]);
        expect(result.map((point) => [point.date, point.value])).toEqual([
            ["2026-01-01", 80],
            ["2026-09-01", -20],
            ["2026-10-09", 80],
        ]);
        expect((result[1].timestamp - result[0].timestamp) / 86_400_000).toBe(
            243,
        );
    });
    it("anchors ranges to the latest complete observation, including the boundary", () => {
        const items = [
            snapshot("2026-01-01"),
            snapshot("2026-01-02"),
            snapshot("2026-04-02"),
            snapshot("2027-01-01", { incomplete: true }),
        ];
        expect(snapshotSeries(items, "90d").map((point) => point.date)).toEqual(
            ["2026-01-02", "2026-04-02"],
        );
        expect(snapshotSeries([], "1y")).toEqual([]);
    });
});
