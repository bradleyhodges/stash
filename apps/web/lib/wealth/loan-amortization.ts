import type { Frequency } from "@repo/database/wealth/types";

export interface LoanSimulationInput {
    asOf: string;
    balance: number;
    /** Annual percentage rate, so 6.25 means 6.25%. */
    annualRate: number;
    payment: number;
    frequency: Frequency;
    nextPaymentDate?: string | null;
    extraMonthlyPayment?: number;
    /** Percentage-point change applied linearly over the first 365 days. */
    rateChange?: number;
}

export interface LoanSimulation {
    points: { date: string; balance: number; interestRate: number }[];
    payoffDate: string | null;
    totalPayments: number | null;
    totalInterest: number | null;
    status: "projected" | "paid-off" | "not-repaying" | "beyond-horizon";
    assumedPaymentDate: boolean;
}

const DAY = 86400000;
const HORIZON_MONTHS = 600;
const MAX_INPUT_AMOUNT = 1e12;
const MONTHS_PER_PAYMENT = {
    month: 1,
    "two-months": 2,
    quarter: 3,
    year: 12,
} as const;
const validAmount = (value: number) =>
    Number.isFinite(value) && value >= 0 && value <= MAX_INPUT_AMOUNT;
const timestamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
const dateString = (time: number) => new Date(time).toISOString().slice(0, 10);

function validDate(date: string | null | undefined): date is string {
    return Boolean(
        date &&
            /^\d{4}-\d{2}-\d{2}$/.test(date) &&
            Number.isFinite(timestamp(date)) &&
            dateString(timestamp(date)) === date,
    );
}

function monthTime(anchor: number, months: number): number {
    const date = new Date(anchor);
    const day = date.getUTCDate();
    // Reset the day first so the native Date setter cannot overflow February.
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months + 1);
    date.setUTCDate(0);
    date.setUTCDate(Math.min(day, date.getUTCDate()));

    return date.getTime();
}

function repaymentSchedule(
    asOf: number,
    frequency: Frequency,
    nextPaymentDate: string | null | undefined,
) {
    const supplied = validDate(nextPaymentDate);
    const anchor = supplied ? timestamp(nextPaymentDate) : asOf;
    const days = frequency === "week" ? 7 : frequency === "fortnight" ? 14 : 0;
    const months =
        frequency === "month" ||
        frequency === "two-months" ||
        frequency === "quarter" ||
        frequency === "year"
            ? MONTHS_PER_PAYMENT[frequency]
            : 0;
    if (!days && !months)
        throw new Error("A valid repayment frequency is required");
    const at = (index: number) =>
        days ? anchor + index * days * DAY : monthTime(anchor, index * months);
    let index = supplied ? 0 : 1;
    if (supplied && anchor < asOf) {
        if (days) index = Math.ceil((asOf - anchor) / (days * DAY));
        else {
            const start = new Date(anchor);
            const end = new Date(asOf);
            const elapsedMonths =
                (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
                end.getUTCMonth() -
                start.getUTCMonth();
            index = Math.floor(elapsedMonths / months);
            if (at(index) < asOf) index++;
        }
    }

    return {
        assumed: !supplied || anchor < asOf,
        next: at(index),
        advance() {
            this.next = at(++index);
        },
    };
}

/** Exact integral of the continuous, clamped annual percentage rate in rate-days. */
function rateCurve(annualRate: number, change: number) {
    const rateAt = (days: number) =>
        Math.max(
            0,
            Math.min(100, annualRate + change * Math.min(days / 365, 1)),
        );
    const boundary = change > 0 ? 100 : 0;
    const rampDays =
        change === 0
            ? 0
            : Math.min(365, ((boundary - annualRate) / change) * 365);
    const heldRate = rateAt(rampDays);

    return {
        rateAt,
        integral(from: number, to: number) {
            const rampFrom = Math.min(from, rampDays);
            const rampTo = Math.min(to, rampDays);

            return (
                ((rampTo - rampFrom) * (rateAt(rampFrom) + rateAt(rampTo))) /
                    2 +
                Math.max(0, to - Math.max(from, rampDays)) * heldRate
            );
        },
    };
}

/**
 * Projects a fixed repayment plan using actual/365 interest on outstanding principal.
 * The opening balance is before any payment due on asOf. Interest covers elapsed
 * days after that opening instant and is settled before each dated payment.
 * Monthly anniversaries post remaining interest to cents, then apply repayments
 * and the separate monthly extra. Fractional cents carry between settlements.
 * Scenario rates vary continuously; integrating their daily average avoids a
 * half-day bias. Output contains monthly closes and the exact final payment date.
 */
export function simulateLoan(input: LoanSimulationInput): LoanSimulation {
    const extra = input.extraMonthlyPayment ?? 0;
    const change = input.rateChange ?? 0;
    if (
        !validDate(input.asOf) ||
        Number(input.asOf.slice(0, 4)) > 9949 ||
        !validAmount(input.balance) ||
        !validAmount(input.payment) ||
        !validAmount(extra) ||
        !Number.isFinite(input.annualRate) ||
        input.annualRate < 0 ||
        input.annualRate > 100 ||
        !Number.isFinite(change)
    )
        throw new Error(
            "Valid dates, non-negative amounts and an annual rate from 0 to 100 are required",
        );

    const start = timestamp(input.asOf);
    const schedule = repaymentSchedule(
        start,
        input.frequency,
        input.nextPaymentDate,
    );
    const rates = rateCurve(input.annualRate, change);
    const opening = Math.round(input.balance * 100);
    const regularPayment = Math.round(input.payment * 100);
    const extraPayment = Math.round(extra * 100);
    const points: LoanSimulation["points"] = [
        {
            date: input.asOf,
            balance: opening / 100,
            interestRate: input.annualRate,
        },
    ];
    let principal = opening;
    let accrued = 0;
    let paid = 0;
    let elapsedDays = 0;
    let yearOpening = opening;
    let month = 1;
    let nextMonth = monthTime(start, month);
    let exceededSafeAmount = false;
    let payoffDate: string | null = opening === 0 ? input.asOf : null;

    const safeAmount = (amount: number) =>
        Number.isFinite(amount) &&
        amount >= 0 &&
        amount <= Number.MAX_SAFE_INTEGER;
    const pay = (amount: number) => {
        const interestDue = Math.round(accrued);
        const debt = principal + interestDue;
        const payment = Math.min(amount, debt);
        if (!safeAmount(debt) || !safeAmount(paid + payment)) return false;
        paid += payment;
        if (payment === debt) {
            principal = 0;
            accrued = 0;
        } else {
            const paidInterest = Math.min(payment, interestDue);
            accrued -= paidInterest;
            principal -= payment - paidInterest;
        }

        return true;
    };

    while (principal > 0 && month <= HORIZON_MONTHS) {
        const eventTime = Math.min(schedule.next, nextMonth);
        const days = (eventTime - start) / DAY;
        accrued += (principal * rates.integral(elapsedDays, days)) / 36500;
        elapsedDays = days;
        if (!safeAmount(principal + Math.round(accrued))) {
            exceededSafeAmount = true;
            break;
        }
        const monthEnd = eventTime === nextMonth;
        if (monthEnd) {
            principal += Math.round(accrued);
            accrued = 0;
        }
        if (eventTime === schedule.next) {
            if (!pay(regularPayment)) {
                exceededSafeAmount = true;
                break;
            }
            schedule.advance();
        }
        if (monthEnd && !pay(extraPayment)) {
            exceededSafeAmount = true;
            break;
        }
        if (principal === 0) payoffDate = dateString(eventTime);
        if (monthEnd || payoffDate)
            points.push({
                date: dateString(eventTime),
                balance: principal / 100,
                interestRate: rates.rateAt(days),
            });
        if (monthEnd) {
            if (month === HORIZON_MONTHS - 12) yearOpening = principal;
            nextMonth = monthTime(start, ++month);
        }
    }

    return {
        points,
        payoffDate,
        totalPayments: payoffDate ? paid / 100 : null,
        totalInterest: payoffDate ? (paid - opening) / 100 : null,
        status:
            opening === 0
                ? "paid-off"
                : payoffDate
                  ? "projected"
                  : exceededSafeAmount || principal >= yearOpening
                    ? "not-repaying"
                    : "beyond-horizon",
        assumedPaymentDate: schedule.assumed,
    };
}
