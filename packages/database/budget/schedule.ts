import type {
    BudgetPlan,
    PlanEntry,
    PlanFrequency,
    PlanOccurrence,
    PlanSchedule,
} from "./types";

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
const dayMs = 86_400_000;
const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);

export function recurringSchedule(
    anchor: string,
    frequency: Exclude<PlanFrequency, "twice-monthly">,
): PlanSchedule {
    const days = { week: 7, fortnight: 14, "four-weeks": 28 }[
        frequency as "week" | "fortnight" | "four-weeks"
    ];
    if (days) return { kind: "interval", anchor, days };
    const months = { month: 1, quarter: 3, year: 12, "two-months": 2 }[
        frequency as "month" | "quarter" | "year" | "two-months"
    ];
    return {
        kind: "monthly",
        anchor,
        months,
        days: [utc(anchor).getUTCDate()],
    };
}

/** Civil dates only: no timezone/DST drift, no repayment phase guessed from an employment start date. */
export function planOccurrences(
    entries: PlanEntry[],
    from: string,
    to: string,
): PlanOccurrence[] {
    const start = utc(from),
        end = utc(to);
    if (
        !Number.isFinite(+start) ||
        !Number.isFinite(+end) ||
        to < from ||
        +end - +start > 366 * dayMs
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
        const amount = entry.amount;
        const floor = [schedule.anchor, entry.startDate ?? from].reduce(
            (latest, date) => (date > latest ? date : latest),
            from,
        );
        const ceiling =
            entry.endDate && entry.endDate < to ? entry.endDate : to;
        if (floor > ceiling) continue;
        const add = (date: string, slot = 0) => {
            if (date >= floor && date <= ceiling)
                result.push({
                    id: `${entry.id}:${date}:${slot}`,
                    date,
                    entry: { ...entry, amount },
                });
        };
        const anchor = utc(schedule.anchor);
        if (schedule.kind === "interval") {
            const first = Math.max(
                0,
                Math.ceil((+utc(floor) - +anchor) / (schedule.days * dayMs)),
            );
            for (let i = first; i <= first + 367; i++) {
                const date = iso(new Date(+anchor + i * schedule.days * dayMs));
                if (date > ceiling) break;
                add(date);
            }
        } else {
            const floorDate = utc(floor);
            const gap =
                (floorDate.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
                floorDate.getUTCMonth() -
                anchor.getUTCMonth();
            const first = Math.max(0, Math.floor(gap / schedule.months));
            for (let i = first; i <= first + 13; i++) {
                const month = new Date(
                    Date.UTC(
                        anchor.getUTCFullYear(),
                        anchor.getUTCMonth() + i * schedule.months,
                        1,
                    ),
                );
                if (iso(month) > ceiling) break;
                const last = new Date(
                    Date.UTC(
                        month.getUTCFullYear(),
                        month.getUTCMonth() + 1,
                        0,
                    ),
                ).getUTCDate();
                for (const [slot, day] of schedule.days.entries())
                    add(
                        iso(
                            new Date(
                                Date.UTC(
                                    month.getUTCFullYear(),
                                    month.getUTCMonth(),
                                    Math.min(day, last),
                                ),
                            ),
                        ),
                        slot,
                    );
            }
        }
    }
    return result.sort(
        (a, b) =>
            a.date.localeCompare(b.date) ||
            a.entry.name.localeCompare(b.entry.name) ||
            a.id.localeCompare(b.id),
    );
}

/** Keep planned averages separate from the exact number of payments in a calendar month. */
export function calendarCoverage(plan: BudgetPlan, from: string, to: string) {
    return plan.entries.filter(
        (entry) =>
            (!entry.startDate || entry.startDate <= to) &&
            (!entry.endDate || entry.endDate >= from) &&
            (entry.issue ||
                entry.amount === null ||
                (entry.amount > 0 && !entry.schedule)),
    );
}
