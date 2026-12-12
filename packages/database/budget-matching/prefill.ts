import type {
    BillPaymentPrefill,
    BillTransaction,
} from "@repo/shared/budget-matching/types";
import type { Frequency } from "@repo/shared/wealth/types";
import { receiptDate } from "../income/matching";
import { compareBillTransactions, isBillPayment } from "./matcher";

const MILLISECONDS_PER_DAY = 86_400_000;

type BillCadence = {
    frequency: Frequency;
    days: number;
    tolerance: number;
    months?: number;
};

const BILL_CADENCES: BillCadence[] = [
    { frequency: "week", days: 7, tolerance: 1 },
    { frequency: "fortnight", days: 14, tolerance: 2 },
    { frequency: "month", days: 30, tolerance: 3, months: 1 },
    { frequency: "two-months", days: 61, tolerance: 4, months: 2 },
    { frequency: "quarter", days: 91, tolerance: 4, months: 3 },
    { frequency: "year", days: 365, tolerance: 3, months: 12 },
];

/** Uses all selected charges; matching tolerances are independent of the planned amount. */
export const suggestBillPaymentPrefill = (
    transactions: BillTransaction[],
    asOf: string = receiptDate(new Date().toISOString()) ??
        new Date().toISOString().slice(0, 10),
): BillPaymentPrefill => {
    const rows = transactions
        .filter(isBillPayment)
        .sort(compareBillTransactions);
    if (
        !rows.length ||
        new Set(rows.map((row) => row.currency.toUpperCase())).size !== 1
    )
        throw new Error("Choose booked expenses in one currency");

    // Budget ten percent above the mean of the selected settled charges
    const amount =
        Math.round(
            (rows.reduce((total, row) => total + Math.abs(row.amount ?? 0), 0) /
                rows.length) *
                110,
        ) / 100;

    const days = [
        ...new Set(rows.flatMap((row) => receiptDate(row.date) ?? [])),
    ];
    const intervals = days
        .slice(1)
        .map(
            (day, index) =>
                (Date.parse(day) - Date.parse(days[index])) /
                MILLISECONDS_PER_DAY,
        );
    const cadence = intervals.length
        ? BILL_CADENCES.find((candidate) =>
              intervals.every(
                  (gap) =>
                      Math.abs(gap - candidate.days) <= candidate.tolerance,
              ),
          )
        : undefined;
    const meanInterval = intervals.length
        ? intervals.reduce((total, gap) => total + gap, 0) / intervals.length
        : null;

    // Project a custom cadence only while the observed gaps stay close to their mean
    const estimatedSchedule =
        cadence ??
        (meanInterval !== null &&
        intervals.every((gap) => Math.abs(gap - meanInterval) <= 3)
            ? { days: meanInterval }
            : null);

    return {
        amount,
        merchant:
            [...rows]
                .reverse()
                .find((row) => row.merchant.trim())
                ?.merchant.trim()
                .slice(0, 160) ?? null,
        frequency: cadence?.frequency ?? null,
        nextDue: estimatedSchedule
            ? nextDate(
                  days[days.length - 1],
                  estimatedSchedule,
                  asOf,
                  calendarAnchorDay(days),
              )
            : null,
    };
};

/** Projects the earliest future or same-day occurrence from the last charge. */
const nextDate = (
    anchor: string,
    cadence: Pick<BillCadence, "days" | "months">,
    asOf: string,
    dayOfMonth: number,
): string | null => {
    const start = new Date(`${anchor}T00:00:00Z`);
    const today = new Date(`${asOf}T00:00:00Z`);
    const elapsedMonths =
        (today.getUTCFullYear() - start.getUTCFullYear()) * 12 +
        today.getUTCMonth() -
        start.getUTCMonth();
    const elapsedDays =
        (today.getTime() - start.getTime()) / MILLISECONDS_PER_DAY;

    // Include an occurrence that rounds to today when the mean gap is fractional
    const first = Math.max(
        1,
        cadence.months
            ? Math.floor(elapsedMonths / cadence.months)
            : Math.ceil((elapsedDays - 0.5) / cadence.days),
    );

    for (let count = first; count <= first + 1; count++) {
        const next = new Date(start);

        // Clamp month-based schedules to the target month's final day
        if (cadence.months) {
            next.setUTCDate(1);
            next.setUTCMonth(start.getUTCMonth() + count * cadence.months + 1);
            next.setUTCDate(0);
            next.setUTCDate(Math.min(dayOfMonth, next.getUTCDate()));
        } else
            next.setTime(
                start.getTime() +
                    Math.round(count * cadence.days) * MILLISECONDS_PER_DAY,
            );

        const value = next.toISOString().slice(0, 10);
        if (value >= asOf) return value;
    }

    return null;
};

/** A short final month alone does not distinguish a fixed date from month-end billing. */
const calendarAnchorDay = (days: string[]): number => {
    const dates = days.map((day) => {
        const date = new Date(`${day}T00:00:00Z`);

        return {
            day: date.getUTCDate(),
            last: new Date(
                Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
            ).getUTCDate(),
        };
    });

    if (dates.every(({ day, last }) => day === last)) return 31;
    const latest = dates[dates.length - 1].day;
    const maximum = Math.max(...dates.map(({ day }) => day));

    return dates.every(({ day, last }) => day === Math.min(maximum, last))
        ? maximum
        : latest;
};
