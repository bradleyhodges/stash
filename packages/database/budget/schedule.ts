import type {
    BudgetPlan,
    PlanEntry,
    PlanFrequency,
    PlanOccurrence,
    PlanSchedule,
} from "@repo/shared/budget/types";
import { recurrenceBetween } from "./recurrence";

export const PLAN_FREQUENCIES: Record<PlanFrequency, string> = {
    week: "Weekly",
    fortnight: "Fortnightly",
    month: "Monthly",
    quarter: "Quarterly",
    year: "Yearly",
    "four-weeks": "Every four weeks",
    "two-months": "Every two months",
    "twice-monthly": "Twice monthly",
};

export const ANNUAL_PAYMENTS: Record<PlanFrequency, number> = {
    week: 52,
    fortnight: 26,
    month: 12,
    quarter: 4,
    year: 1,
    "four-weeks": 13,
    "two-months": 6,
    "twice-monthly": 24,
};

const MILLISECONDS_PER_DAY = 86_400_000;
const MAX_CALENDAR_DAYS = 366;

const DAY_INTERVALS = { week: 7, fortnight: 14, "four-weeks": 28 };

const MONTH_INTERVALS = { month: 1, quarter: 3, year: 12, "two-months": 2 };

/** Builds a day-based or month-based schedule anchored to the supplied due date. */
export const recurringSchedule = (
    anchor: string,
    frequency: Exclude<PlanFrequency, "twice-monthly">,
): PlanSchedule => {
    const days = DAY_INTERVALS[frequency as keyof typeof DAY_INTERVALS];
    if (days) return { kind: "interval", anchor, days };

    const months = MONTH_INTERVALS[frequency as keyof typeof MONTH_INTERVALS];

    return {
        kind: "monthly",
        anchor,
        months,
        days: [utc(anchor).getUTCDate()],
    };
};

/** Civil dates only: no timezone/DST drift, no repayment phase guessed from an employment start date. */
export const planOccurrences = (
    entries: PlanEntry[],
    from: string,
    to: string,
): PlanOccurrence[] => {
    const start = utc(from);
    const end = utc(to);
    if (
        !Number.isFinite(+start) ||
        !Number.isFinite(+end) ||
        to < from ||
        +end - +start > MAX_CALENDAR_DAYS * MILLISECONDS_PER_DAY
    )
        throw new RangeError("Choose a calendar range of at most one year");

    const result: PlanOccurrence[] = [];

    for (const entry of entries) {
        const schedule = entry.schedule;
        if (
            !schedule ||
            entry.amount === null ||
            entry.issue ||
            entry.amount === 0
        )
            continue;

        // Intersect the requested window with dates when the entry is active
        const amount = entry.amount;
        const floor = [entry.startDate ?? from].reduce(
            (latest, date) => (date > latest ? date : latest),
            from,
        );
        const ceiling =
            entry.endDate && entry.endDate < to ? entry.endDate : to;
        if (floor > ceiling) continue;

        // Preserve each recurring slot while applying one set of added dates
        const slots =
            schedule.kind === "monthly"
                ? schedule.days.map((day) => ({ ...schedule, days: [day] }))
                : [schedule];
        for (const [slot, part] of slots.entries()) {
            for (const date of recurrenceBetween(part, floor, ceiling, {
                ...schedule,
                additionalDates: slot === 0 ? schedule.additionalDates : [],
            })) {
                result.push({
                    id: `${entry.id}:${date}:${slot}`,
                    date,
                    entry: { ...entry, amount },
                });
            }
        }
    }

    return result.sort(
        (a, b) =>
            a.date.localeCompare(b.date) ||
            a.entry.name.localeCompare(b.entry.name) ||
            a.id.localeCompare(b.id),
    );
};

const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);

/** Keep planned averages separate from the exact number of payments in a calendar month. */
export const calendarCoverage = (
    plan: BudgetPlan,
    from: string,
    to: string,
): PlanEntry[] => {
    return plan.entries.filter(
        (entry) =>
            (!entry.startDate || entry.startDate <= to) &&
            (!entry.endDate || entry.endDate >= from) &&
            (entry.issue ||
                entry.amount === null ||
                (entry.amount > 0 && !entry.schedule)),
    );
};
