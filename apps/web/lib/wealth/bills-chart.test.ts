import type { PlanEntry } from "@repo/database/budget/types";
import { describe, expect, it } from "vitest";

import { billsCashflowMonths } from "./bills-chart";

const entry = (overrides: Partial<PlanEntry> = {}): PlanEntry => ({
    id: "budget:insurance",
    sourceId: "insurance",
    source: "budget",
    name: "Insurance",
    detail: "Monthly",
    href: "/budget",
    direction: "expense",
    currency: "AUD",
    amount: 100,
    frequency: "month",
    monthlyAmount: 100,
    startDate: null,
    endDate: null,
    active: true,
    schedule: { kind: "monthly", anchor: "2026-01-31", months: 1, days: [31] },
    issue: null,
    ...overrides,
});

describe("bills cashflow months", () => {
    it("includes three past months, the current month, and twelve future months across year boundaries", () => {
        const months = billsCashflowMonths([entry()], "2026-10-14", "AUD");
        expect(months).toHaveLength(16);
        expect(months[0]).toMatchObject({ month: "2026-07", period: "past" });
        expect(months[3]).toMatchObject({
            month: "2026-10",
            period: "current",
        });
        expect(months[15]).toMatchObject({
            month: "2027-10",
            period: "upcoming",
        });
        expect(months.every((month) => month.outgoings === 100)).toBe(true);
    });

    it("counts actual weekly dates rather than using monthly averages", () => {
        const months = billsCashflowMonths(
            [
                entry({
                    direction: "income",
                    amount: 1200,
                    monthlyAmount: 5200,
                    schedule: {
                        kind: "interval",
                        anchor: "2026-01-02",
                        days: 7,
                    },
                }),
            ],
            "2026-10-14",
            "AUD",
        );
        expect(months.find((month) => month.month === "2026-10")).toMatchObject(
            {
                income: 6000,
                outgoings: 0,
                payments: 5,
            },
        );
        expect(months.find((month) => month.month === "2026-11")?.income).toBe(
            4800,
        );
    });

    it("clamps month-end schedules in a leap year without drifting the following month", () => {
        const months = billsCashflowMonths(
            [
                entry({
                    schedule: {
                        kind: "monthly",
                        anchor: "2028-01-31",
                        months: 1,
                        days: [31],
                    },
                }),
            ],
            "2028-02-29",
            "AUD",
        );
        expect(
            months.find((month) => month.month === "2028-02")?.payments,
        ).toBe(1);
        expect(
            months.find((month) => month.month === "2028-03")?.payments,
        ).toBe(1);
    });

    it("respects both source dates and the first known scheduled date", () => {
        const months = billsCashflowMonths(
            [
                entry({
                    startDate: "2026-09-01",
                    endDate: "2026-11-30",
                    schedule: {
                        kind: "monthly",
                        anchor: "2026-10-15",
                        months: 1,
                        days: [15],
                    },
                }),
            ],
            "2026-10-14",
            "AUD",
        );
        expect(
            months
                .filter((month) => month.payments)
                .map((month) => month.month),
        ).toEqual(["2026-10", "2026-11"]);
        const startsLater = billsCashflowMonths(
            [entry({ startDate: "2026-11-01", endDate: "2026-11-30" })],
            "2026-10-14",
            "AUD",
        );
        expect(
            startsLater
                .filter((month) => month.payments)
                .map((month) => month.month),
        ).toEqual(["2026-11"]);
    });

    it("excludes missing dates, unknown amounts and source issues instead of inventing cashflow", () => {
        const months = billsCashflowMonths(
            [
                entry({ schedule: null }),
                entry({ amount: null }),
                entry({ issue: "Choose a payment date" }),
                entry({ amount: 0 }),
            ],
            "2026-10-14",
            "AUD",
        );
        expect(
            months.every(
                (month) =>
                    month.payments === 0 &&
                    month.income === 0 &&
                    month.outgoings === 0,
            ),
        ).toBe(true);
    });

    it("keeps currencies separate and sums payment amounts in cents", () => {
        const entries = [
            entry({ amount: 0.1 }),
            entry({ amount: 0.2 }),
            entry({ currency: "USD", amount: 999 }),
        ];
        expect(
            billsCashflowMonths(entries, "2026-10-14", "AUD")[3]?.outgoings,
        ).toBe(0.3);
        expect(
            billsCashflowMonths(entries, "2026-10-14", "USD")[3]?.outgoings,
        ).toBe(999);
        expect(
            billsCashflowMonths(entries, "2026-10-14", "EUR")[3]?.payments,
        ).toBe(0);
    });

    it("leaves an empty plan empty and rejects invalid reporting dates", () => {
        expect(
            billsCashflowMonths([], "2026-10-14", "AUD").every(
                (month) => month.payments === 0,
            ),
        ).toBe(true);
        expect(() => billsCashflowMonths([], "2026-02-30", "AUD")).toThrow(
            RangeError,
        );
        expect(() => billsCashflowMonths([], "unknown", "AUD")).toThrow(
            RangeError,
        );
    });
});
