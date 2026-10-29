import type { Frequency } from "../wealth/types";
import { boundedInteger, boundedNumber } from "./validation";

const PERIODS: Record<Frequency, number> = {
    week: 52,
    fortnight: 26,
    month: 12,
    "two-months": 6,
    quarter: 4,
    year: 1,
};

/** Nominal 52-week/26-fortnight conversion, rather than a calendar payment count. */
export function annualise(amount: number, frequency: Frequency): number {
    boundedNumber(amount, "Amount");
    if (!Object.hasOwn(PERIODS, frequency))
        throw new RangeError("Select a supported frequency.");

    return amount * PERIODS[frequency];
}

/** Strict date-only parsing avoids local timezone and permissive Date rollover errors. */
export function parseDateOnly(value: string): Date {
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number(value.slice(0, 4)) < 1000
    ) {
        throw new RangeError("Enter a valid calendar date (YYYY-MM-DD).");
    }
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    ) {
        throw new RangeError("Enter a valid calendar date (YYYY-MM-DD).");
    }

    return date;
}

/** Add from the original anchor; clamp to the destination month's final day. */
export function addCalendarMonths(value: string, months: number): string {
    const date = parseDateOnly(value);
    boundedInteger(months, "Months", 0, 1200);
    const target = new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1),
    );
    const lastDay = new Date(
        Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    target.setUTCDate(Math.min(date.getUTCDate(), lastDay));
    if (target.getUTCFullYear() > 9999)
        throw new RangeError(
            "The projected date is outside the supported calendar.",
        );

    return target.toISOString().slice(0, 10);
}

/** ATO excludes acquisition and disposal days: the anniversary itself does not qualify. */
export function heldOverTwelveMonths(
    acquired: string,
    disposed: string,
): boolean {
    parseDateOnly(disposed);

    return disposed > addCalendarMonths(acquired, 12);
}
