import { z } from "zod";

const DAY_MS = 86_400_000;

/** Annual start dates must exist in every year, including non-leap years. */
export const annualStartMonthDays = (month: number): number =>
    new Date(Date.UTC(2001, month, 0)).getUTCDate();

/** Only calendar display preferences are accepted; ownership comes from the session. */
export const financialCalendarSchema = z
    .strictObject({
        startMonth: z.number().int().min(1).max(12),
        startDay: z.number().int().min(1).max(31),
        timeZone: z
            .string()
            .min(1)
            .max(100)
            .refine((value) => {
                try {
                    new Intl.DateTimeFormat("en", { timeZone: value }).format(
                        0,
                    );
                    return true;
                } catch {
                    return false;
                }
            }, "Choose a valid time zone"),
    })
    .refine(
        ({ startMonth, startDay }) =>
            startDay <= annualStartMonthDays(startMonth),
        {
            path: ["startDay"],
            message: "Choose a start date that exists every year",
        },
    );

export type FinancialCalendarPreferences = z.infer<
    typeof financialCalendarSchema
>;

export interface FinancialQuarter {
    startYear: number;
    endYear: number;
    quarter: number;
    startDate: string;
    endDate: string;
    daysInQuarter: number;
    daysRemaining: number;
    elapsedDays: number;
}

/** Anchor each boundary to the original day, clamping only the shorter months. */
const boundary = (year: number, month: number, day: number): number => {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Date.UTC(year, month, Math.min(day, lastDay));
};

/**
 * Resolves a financial quarter from validated preferences and an absolute instant.
 * UTC arithmetic represents civil dates, avoiding 23/25-hour DST day errors.
 * Remaining days include today; endDate is the last included day of the quarter.
 */
export const financialQuarterAt = (
    now: Date,
    preferences: FinancialCalendarPreferences,
): FinancialQuarter => {
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: preferences.timeZone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
    }).formatToParts(now);
    const year = Number(parts.find((part) => part.type === "year")?.value);
    const month = Number(parts.find((part) => part.type === "month")?.value);
    const day = Number(parts.find((part) => part.type === "day")?.value);
    const today = Date.UTC(year, month - 1, day);
    const startMonth = preferences.startMonth - 1;
    const startYear =
        today < boundary(year, startMonth, preferences.startDay)
            ? year - 1
            : year;

    // Half-open intervals assign the entire boundary day to the new quarter.
    const boundaries = Array.from({ length: 5 }, (_, index) =>
        boundary(startYear, startMonth + index * 3, preferences.startDay),
    );
    const index = boundaries.findIndex(
        (start, index) =>
            index < 4 && today >= start && today < boundaries[index + 1],
    );
    const start = boundaries[index];
    const end = boundaries[index + 1];

    return {
        startYear,
        endYear: new Date(boundaries[4] - DAY_MS).getUTCFullYear(),
        quarter: index + 1,
        startDate: new Date(start).toISOString().slice(0, 10),
        endDate: new Date(end - DAY_MS).toISOString().slice(0, 10),
        daysInQuarter: (end - start) / DAY_MS,
        daysRemaining: (end - today) / DAY_MS,
        elapsedDays: (today - start) / DAY_MS,
    };
};
