import type {
    BudgetPlan,
    PlanEntry,
    PlanFrequency,
    PlanOccurrence,
    PlanSchedule,
} from "@repo/shared/budget/types";
import type { Budget } from "@repo/shared/wealth/types";
import { nextRecurrence, recurrenceBetween } from "./recurrence";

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

/** Returns the earliest payment that can establish the phase of a saved budget schedule. */
export const budgetPaymentStart = (
    anchor: string,
    frequency: Budget["frequency"],
): string => {
    const schedule = recurringSchedule(anchor, frequency);

    // Accept early payments in the due month or within one interval of a weekly due date
    return schedule.kind === "monthly"
        ? `${anchor.slice(0, 7)}-01`
        : offsetDate(anchor, 1 - schedule.days);
};

/** Finds the next due date in the saved cadence or the cadence established by a matched payment. */
export const nextBudgetDueDate = (
    schedule: PlanSchedule,
    frequency: Budget["frequency"],
    asOf: string,
    paymentDate?: string,
): string => {
    // A payment covers its own date, while an unpaid occurrence is still due today
    const recurrence = paymentDate
        ? recurringSchedule(paymentDate, frequency)
        : schedule;
    const floor = paymentDate === asOf ? offsetDate(asOf, 1) : asOf;
    const startsInFuture = recurrence.anchor > floor;
    let from = startsInFuture ? recurrence.anchor : floor;

    // A one-off addition can precede the first recurring occurrence
    const excluded = new Set(schedule.excludedDates);
    const earlierAddition = schedule.additionalDates
        ?.filter((date) => date >= floor && date < from && !excluded.has(date))
        .sort()[0];
    if (earlierAddition) return earlierAddition;
    if (from === recurrence.anchor && !excluded.has(from)) return from;

    // Each year window without a due date consumes at least one excluded occurrence
    for (let window = 0; window <= excluded.size; window++) {
        const next = nextRecurrence(recurrence, from, schedule);
        if (next) return next;

        from = offsetDate(from, MAX_CALENDAR_DAYS + 1);
    }

    return schedule.anchor;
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

        // Keep past occurrences on the original schedule and phase future ones from the payment
        const paid = entry.lastMatchedPaymentDate;
        const throughPayment = paid && paid < ceiling ? paid : ceiling;
        const periods =
            paid && entry.budget
                ? [
                      { schedule, from: floor, to: throughPayment },
                      {
                          schedule: recurringSchedule(
                              paid,
                              entry.budget.frequency,
                          ),
                          from: paid < floor ? floor : offsetDate(paid, 1),
                          to: ceiling,
                      },
                  ]
                : [{ schedule, from: floor, to: ceiling }];

        for (const period of periods) {
            if (period.from > period.to) continue;

            // Preserve each recurring slot while applying one set of added dates
            const part = period.schedule;
            const slots =
                part.kind === "monthly"
                    ? part.days.map((day) => ({ ...part, days: [day] }))
                    : [part];
            for (const [slot, recurrence] of slots.entries()) {
                for (const date of recurrenceBetween(
                    recurrence,
                    period.from,
                    period.to,
                    {
                        ...schedule,
                        additionalDates:
                            slot === 0 ? schedule.additionalDates : [],
                    },
                )) {
                    result.push({
                        id: `${entry.id}:${date}:${slot}`,
                        date,
                        entry: { ...entry, amount },
                    });
                }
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

/** Shifts a civil date by whole days without crossing a local timezone boundary. */
const offsetDate = (date: string, days: number): string =>
    new Date(+utc(date) + days * MILLISECONDS_PER_DAY)
        .toISOString()
        .slice(0, 10);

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
