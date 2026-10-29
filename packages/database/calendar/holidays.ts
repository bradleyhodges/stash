import "server-only";

import Holidays from "date-holidays";

import { validHolidayLocation } from "../instance-config/location";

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
const DAY = 86_400_000;
const years = new Map<string, Map<string, PaymentDay["holidays"]>>();

function parseDate(value: string): Date {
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
}

function holidayYear(location: HolidayLocation, year: number) {
    const key = `${location.country}:${location.region}:${year}`;
    const cached = years.get(key);
    if (cached) return cached;
    const [state, region] = location.region.split("/");
    // UTC preserves civil calendar dates without depending on the server's timezone.
    const calendar = new Holidays(
        { country: location.country, state: state || undefined, region },
        { timezone: "UTC", languages: "en", types: ["public", "bank"] },
    );
    const dates = new Map<string, PaymentDay["holidays"]>();
    for (const holiday of calendar.getHolidays(year)) {
        if (holiday.type !== "public" && holiday.type !== "bank") continue;
        const first = Date.parse(`${holiday.date.slice(0, 10)}T00:00:00Z`);
        // Include every civil day touched by a holiday, including partial bank closures.
        for (
            let stamp = first;
            stamp < +holiday.end && stamp < first + 32 * DAY;
            stamp += DAY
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
    const oldest = years.keys().next().value;
    if (years.size >= 64 && oldest !== undefined) years.delete(oldest);
    years.set(key, dates);

    return dates;
}

/** Public and bank holidays are calendar guidance, not a bank settlement guarantee. */
export function paymentDay(
    date: string,
    location: HolidayLocation,
): PaymentDay | null {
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
    const describe = (day: Date) => {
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
    let next = start;
    for (let offset = 0; offset <= 31; offset++) {
        next = new Date(+start + offset * DAY);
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
}
