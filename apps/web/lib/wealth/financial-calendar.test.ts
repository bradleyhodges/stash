import {
    financialCalendarSchema,
    financialQuarterAt,
} from "@repo/shared/wealth/financial-calendar";
import { describe, expect, it } from "vitest";

const preferences = { startMonth: 7, startDay: 1, timeZone: "Australia/Perth" };

describe("financial calendar", () => {
    it.each([
        ["2026-07-01", 1, "2026-07-01", "2026-09-30", 92, 92],
        ["2026-09-30", 1, "2026-07-01", "2026-09-30", 92, 1],
        ["2026-10-01", 2, "2026-10-01", "2026-12-31", 92, 92],
        ["2026-11-05", 2, "2026-10-01", "2026-12-31", 92, 57],
        ["2027-01-01", 3, "2027-01-01", "2027-03-31", 90, 90],
        ["2027-04-01", 4, "2027-04-01", "2027-06-30", 91, 91],
        ["2027-06-30", 4, "2027-04-01", "2027-06-30", 91, 1],
    ])(
        "counts the whole civil day on %s",
        (date, quarter, startDate, endDate, daysInQuarter, daysRemaining) => {
            const result = financialQuarterAt(
                new Date(`${date}T12:00:00+08:00`),
                preferences,
            );
            expect(result).toMatchObject({
                quarter,
                startDate,
                endDate,
                daysInQuarter,
                daysRemaining,
                startYear: 2026,
                endYear: 2027,
            });
            expect(result.elapsedDays + result.daysRemaining).toBe(
                daysInQuarter,
            );
        },
    );

    it("rolls into the next financial year at midnight in the chosen zone", () => {
        expect(
            financialQuarterAt(new Date("2027-06-30T15:59:59Z"), preferences),
        ).toMatchObject({ quarter: 4, daysRemaining: 1 });
        expect(
            financialQuarterAt(new Date("2027-06-30T16:00:00Z"), preferences),
        ).toMatchObject({
            quarter: 1,
            startYear: 2027,
            endYear: 2028,
            daysRemaining: 92,
        });
    });

    it("uses actual calendar days across leap years and daylight saving", () => {
        expect(
            financialQuarterAt(new Date("2028-02-29T12:00:00Z"), preferences),
        ).toMatchObject({ daysInQuarter: 91, daysRemaining: 32 });
        const sydney = { ...preferences, timeZone: "Australia/Sydney" };
        const before = financialQuarterAt(
            new Date("2026-10-03T13:59:59Z"),
            sydney,
        );
        const after = financialQuarterAt(
            new Date("2026-10-04T13:00:00Z"),
            sydney,
        );
        expect(before.daysRemaining - after.daysRemaining).toBe(2);
    });

    it("supports calendar years and a mid-month financial year", () => {
        expect(
            financialQuarterAt(new Date("2026-11-05T00:00:00Z"), {
                ...preferences,
                startMonth: 1,
            }),
        ).toMatchObject({ quarter: 4, startYear: 2026, endYear: 2026 });
        expect(
            financialQuarterAt(new Date("2026-04-05T12:00:00Z"), {
                ...preferences,
                startMonth: 4,
                startDay: 6,
            }),
        ).toMatchObject({
            quarter: 4,
            daysRemaining: 1,
            endDate: "2026-04-05",
        });
        expect(
            financialQuarterAt(new Date("2026-04-06T00:00:00Z"), {
                ...preferences,
                startMonth: 4,
                startDay: 6,
            }),
        ).toMatchObject({
            quarter: 1,
            startDate: "2026-04-06",
            endDate: "2026-07-05",
        });
    });

    it("clamps short quarter months without drifting subsequent boundaries", () => {
        const monthEnd = { ...preferences, startMonth: 1, startDay: 31 };
        expect(
            financialQuarterAt(new Date("2026-04-30T00:00:00Z"), monthEnd),
        ).toMatchObject({
            quarter: 2,
            startDate: "2026-04-30",
            endDate: "2026-07-30",
        });
        expect(
            financialQuarterAt(new Date("2026-07-31T00:00:00Z"), monthEnd),
        ).toMatchObject({
            quarter: 3,
            startDate: "2026-07-31",
            endDate: "2026-10-30",
        });
    });

    it.each([
        { startMonth: 0 },
        { startMonth: 13 },
        { startMonth: 2, startDay: 29 },
        { startMonth: 4, startDay: 31 },
        { startDay: 0 },
        { startDay: 1.5 },
        { timeZone: "not/a-zone" },
        { timeZone: "" },
        { user: "another-owner" },
    ])("rejects invalid annual settings: %j", (change) => {
        expect(
            financialCalendarSchema.safeParse({ ...preferences, ...change })
                .success,
        ).toBe(false);
    });

    it.each(["UTC", "Australia/Perth", "Pacific/Chatham", "America/New_York"])(
        "accepts the IANA zone %s",
        (timeZone) => {
            expect(
                financialCalendarSchema.parse({ ...preferences, timeZone })
                    .timeZone,
            ).toBe(timeZone);
        },
    );
});
