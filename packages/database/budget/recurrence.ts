import type { RecurrenceExceptions } from "@repo/shared/budget/recurrence-types";
import type { PlanSchedule } from "@repo/shared/budget/types";
import { RRule, RRuleSet } from "rrule";

export type { RecurrenceExceptions } from "@repo/shared/budget/recurrence-types";

const MILLISECONDS_PER_DAY = 86_400_000;
const MAX_CALENDAR_DAYS = 366;
const MAX_RECURRENCE_EXCEPTIONS = 100;
const MAX_OCCURRENCES = 500;

/** Strict civil-date parsing avoids JavaScript's silent rollover of invalid dates. */
export const recurrenceDate = (value: string): Date => {
    const date = new Date(`${value}T00:00:00Z`);
    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(+date) ||
        date.toISOString().slice(0, 10) !== value
    )
        throw new RangeError("Use a valid calendar date");

    return date;
};

/** Each monthly slot clamps independently; set semantics deduplicate coincident slots. */
export const recurrenceSet = (
    schedule: PlanSchedule,
    exceptions: RecurrenceExceptions = schedule,
): RRuleSet => {
    const dtstart = recurrenceDate(schedule.anchor);
    const set = new RRuleSet();

    if (schedule.kind === "interval") {
        if (
            !Number.isInteger(schedule.days) ||
            schedule.days < 1 ||
            schedule.days > MAX_CALENDAR_DAYS
        )
            throw new RangeError("Invalid recurrence interval");
        set.rrule(
            new RRule({ freq: RRule.DAILY, interval: schedule.days, dtstart }),
        );
    } else {
        if (
            !Number.isInteger(schedule.months) ||
            schedule.months < 1 ||
            schedule.months > 12 ||
            !schedule.days.length ||
            schedule.days.length > 31
        )
            throw new RangeError("Invalid monthly recurrence");
        for (const day of new Set(schedule.days)) {
            if (!Number.isInteger(day) || day < 1 || day > 31)
                throw new RangeError("Invalid recurrence day");

            // Select the requested day or the month's final day if it arrives first
            set.rrule(
                new RRule({
                    freq: RRule.MONTHLY,
                    interval: schedule.months,
                    dtstart,
                    bymonthday: Array.from(
                        { length: 32 - day },
                        (_, i) => day + i,
                    ).concat(-1),
                    bysetpos: 1,
                }),
            );
        }
    }

    // Apply explicit additions and exclusions after building the base recurrence
    for (const [dates, add] of [
        [exceptions.additionalDates ?? [], (date: Date) => set.rdate(date)],
        [exceptions.excludedDates ?? [], (date: Date) => set.exdate(date)],
    ] as const) {
        if (dates.length > MAX_RECURRENCE_EXCEPTIONS)
            throw new RangeError("Use at most 100 recurrence exceptions");
        for (const value of dates) add(recurrenceDate(value));
    }

    return set;
};

/** RFC 5545 recurrence lines for future calendar integration. */
export const recurrenceLines = (
    schedule: PlanSchedule,
    exceptions: RecurrenceExceptions = schedule,
): string[] => recurrenceSet(schedule, exceptions).valueOf();

/** Bounded to one year, with an explicit output cap even for caller-provided schedules. */
export const recurrenceBetween = (
    schedule: PlanSchedule,
    from: string,
    to: string,
    exceptions: RecurrenceExceptions = schedule,
): string[] => {
    const start = recurrenceDate(from);
    const end = recurrenceDate(to);
    if (
        +end < +start ||
        +end - +start > MAX_CALENDAR_DAYS * MILLISECONDS_PER_DAY
    )
        throw new RangeError("Choose a calendar range of at most one year");

    // Skip full cycles before the window while retaining the original recurrence phase
    const anchor = recurrenceDate(schedule.anchor);
    let aligned = schedule;
    if (+start > +anchor) {
        if (schedule.kind === "interval") {
            const steps = Math.floor(
                (+start - +anchor) / (schedule.days * MILLISECONDS_PER_DAY),
            );
            if (Number.isFinite(steps))
                aligned = {
                    ...schedule,
                    anchor: new Date(
                        +anchor + steps * schedule.days * MILLISECONDS_PER_DAY,
                    )
                        .toISOString()
                        .slice(0, 10),
                };
        } else {
            const gap =
                (start.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
                start.getUTCMonth() -
                anchor.getUTCMonth();
            const steps = Math.floor(gap / schedule.months);
            if (steps > 0)
                aligned = {
                    ...schedule,
                    anchor: new Date(
                        Date.UTC(
                            anchor.getUTCFullYear(),
                            anchor.getUTCMonth() + steps * schedule.months,
                            1,
                        ),
                    )
                        .toISOString()
                        .slice(0, 10),
                };
        }
    }

    return recurrenceSet(aligned, exceptions)
        .between(start, end, true, (_, index) => index < MAX_OCCURRENCES)
        .map((date) => date.toISOString().slice(0, 10));
};

/** Search only the next year so exclusions cannot cause an unbounded next-date query. */
export const nextRecurrence = (
    schedule: PlanSchedule,
    from: string,
    exceptions: RecurrenceExceptions = schedule,
): string | null => {
    const end = recurrenceDate(from);
    end.setUTCDate(end.getUTCDate() + MAX_CALENDAR_DAYS);

    return (
        recurrenceBetween(
            schedule,
            from,
            end.toISOString().slice(0, 10),
            exceptions,
        )[0] ?? null
    );
};
