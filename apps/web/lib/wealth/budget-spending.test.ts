import { describe, expect, it } from "vitest";

import { assessMonthlySpending } from "./budget-spending";

describe("monthly spending pace", () => {
    it("compares spending with the elapsed share of the monthly budget", () => {
        expect(assessMonthlySpending(3100, 1200, "2026-10-12")).toEqual({
            expectedToDate: 1200,
            projectedTotal: 3100,
            onTrack: true,
        });
        expect(
            assessMonthlySpending(3100, 1200.01, "2026-10-12"),
        ).toMatchObject({
            onTrack: false,
        });
    });

    it("uses the actual number of days in the month", () => {
        expect(assessMonthlySpending(2900, 1400, "2028-02-14")).toEqual({
            expectedToDate: 1400,
            projectedTotal: 2900,
            onTrack: true,
        });
    });

    it("does not assess missing budgets, invalid totals or invalid dates", () => {
        expect(assessMonthlySpending(0, 0, "2026-10-12")).toBeNull();
        expect(
            assessMonthlySpending(3100, Number.NaN, "2026-10-12"),
        ).toBeNull();
        expect(assessMonthlySpending(3100, 1200, "2026-02-30")).toBeNull();
    });
});
