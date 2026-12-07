import "server-only";

import Holidays from "date-holidays";
import { validHolidayLocation } from "../instance-config/location";

const MILLISECONDS_PER_DAY = 86_400_000;
const MAX_CACHED_HOLIDAY_YEARS = 64;
const MAX_HOLIDAY_SPAN_DAYS = 32;
const MAX_BUSINESS_DAY_SEARCH = 31;

export interface HolidayLocation {
    country: string;
    region: string;
}

export interface PaymentDay {
    date: string;
    holidays: { name: string; type: "public" | "bank" }[];
    weekend: boolean;
    nextBusinessDay: string;
}

type HolidayDates = Map<string, PaymentDay["holidays"]>;

const holidayYears = new Map<string, HolidayDates>();

/**
 * Describes regional holidays and weekends and finds the next eligible business day.
 *
 * @param date - The requested date in ISO calendar format.
 * @param location - The supported country and optional region for the payment calendar.
 *
 * @returns Calendar guidance, or null when the location is unconfigured.
 *
 * @throws {RangeError} If the date or location is unsupported or no business day is found.
 */
export const paymentDay = (
    date: string,
    location: HolidayLocation,
): PaymentDay | null => {
    const start = parseDate(date);
    if (!validHolidayLocation(location.country, location.region))
        throw new RangeError("Unsupported holiday location");
    if (!location.country) return null;

    const locale = new Intl.Locale(`und-${location.country}`) as Intl.Locale & {
        getWeekInfo?: () => { weekend: number[] };
        weekInfo?: { weekend: number[] };
    };
    const weekendDays =
        locale.getWeekInfo?.().weekend ?? locale.weekInfo?.weekend;
    if (!weekendDays)
        throw new Error(
            "This runtime does not support regional weekend information",
        );

    /** Combines both calendar years to cover holidays that extend into January. */
    const describe = (day: Date): Pick<PaymentDay, "holidays" | "weekend"> => {
        const value = day.toISOString().slice(0, 10);
        const year = day.getUTCFullYear();
        const holidays = [
            ...(holidayYear(location, year - 1).get(value) ?? []),
            ...(holidayYear(location, year).get(value) ?? []),
        ];

        return {
            holidays,
            weekend: weekendDays.includes(day.getUTCDay() || 7),
        };
    };

    const current = describe(start);

    // Start on the requested date because it may already be a business day
    for (let offset = 0; offset <= MAX_BUSINESS_DAY_SEARCH; offset++) {
        const next = new Date(+start + offset * MILLISECONDS_PER_DAY);
        const day = offset === 0 ? current : describe(next);
        if (!day.weekend && !day.holidays.length)
            return {
                date,
                holidays: current.holidays.map((holiday) => ({ ...holiday })),
                weekend: current.weekend,
                nextBusinessDay: next.toISOString().slice(0, 10),
            };
    }

    throw new RangeError("No business day found within 31 days");
};

/** Parses a supported ISO calendar day and rejects rollover dates. */
const parseDate = (value: string): Date => {
    const date = new Date(`${value}T00:00:00Z`);
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(+date) ||
        date.toISOString().slice(0, 10) !== value ||
        value < "1970-01-01" ||
        value > "2079-12-31"
    )
        throw new RangeError("Choose a date between 1970 and 2079");

    return date;
};

/** Expands public and bank holidays to the civil days they affect, caching per location and year. */
const holidayYear = (location: HolidayLocation, year: number): HolidayDates => {
    const key = `${location.country}:${location.region}:${year}`;
    const cached = holidayYears.get(key);
    if (cached) return cached;

    const [state, region] = location.region.split("/");
    // Use UTC to preserve civil dates regardless of the server's time zone
    const calendar = new Holidays(
        { country: location.country, state: state || undefined, region },
        { timezone: "UTC", languages: "en", types: ["public", "bank"] },
    );
    const dates: HolidayDates = new Map();

    for (const holiday of calendar.getHolidays(year)) {
        if (holiday.type !== "public" && holiday.type !== "bank") continue;
        const first = Date.parse(`${holiday.date.slice(0, 10)}T00:00:00Z`);

        // Include every civil day touched by a holiday, including partial bank closures
        for (
            let stamp = first;
            stamp < +holiday.end &&
            stamp < first + MAX_HOLIDAY_SPAN_DAYS * MILLISECONDS_PER_DAY;
            stamp += MILLISECONDS_PER_DAY
        ) {
            const date = new Date(stamp).toISOString().slice(0, 10);
            const entries = dates.get(date) ?? [];
            if (
                !entries.some(
                    (entry) =>
                        entry.name === holiday.name &&
                        entry.type === holiday.type,
                )
            )
                entries.push({ name: holiday.name, type: holiday.type });
            dates.set(date, entries);
        }
    }

    // Evict the earliest inserted location-year once the cache reaches its cap
    const oldest = holidayYears.keys().next().value;
    if (holidayYears.size >= MAX_CACHED_HOLIDAY_YEARS && oldest !== undefined)
        holidayYears.delete(oldest);
    holidayYears.set(key, dates);

    return dates;
};
