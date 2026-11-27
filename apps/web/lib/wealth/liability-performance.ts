import { ANNUAL_PAYMENTS } from "@repo/database/budget/schedule";
import type {
    LiabilityPerformanceInputs,
    LiabilityPerformanceLoan,
} from "@repo/database/wealth/liability-performance-read";
import { bundledRateHistory } from "@repo/database/wealth/rate-history";
import { wealthToday } from "@repo/database/wealth/reporting-date";

import { type LoanSimulation, simulateLoan } from "./loan-amortization";
import {
    type LoanRateEvidence,
    loanRateEvidence,
    type RateHistoryContext,
} from "./loan-rate-scenarios";

export type PerformanceInputs = LiabilityPerformanceInputs;
export interface PerformancePoint {
    date: string;
    balance: number;
    interestRate: number;
    source:
        | "original"
        | "observed"
        | "payment"
        | "inferred"
        | "carried"
        | "projected";
}
export interface LoanPerformance {
    id: string;
    name: string;
    currency: string;
    originalBalance: number;
    currentBalance: number | null;
    principalRepaid: number | null;
    progress: number | null;
    startDate: string | null;
    endDate: string | null;
    monthlyPayment: number | null;
    extraMonthlyPayment: number;
    paymentSource: "budget" | "scheduled";
    annualRate: number | null;
    annualRateChange: number;
    rateTrendYears: number;
    history: PerformancePoint[];
    forecast: PerformancePoint[];
    historyEstimated: boolean;
    payoffDate: string | null;
    totalFuturePayments: number | null;
    futureInterest: number | null;
    rateEvidence: LoanRateEvidence | null;
    scenarios: { lower: LoanScenario; higher: LoanScenario } | null;
    forecastRange: { date: string; lower: number; upper: number }[];
    acceleration: {
        interestSaved: number | null;
        daysSaved: number | null;
        scheduledPayoffDate: string | null;
    } | null;
    estimatedLifetimePayments: number | null;
    estimatedPastInterest: number | null;
    recordedPastPayments: number;
    status:
        | "paid-off"
        | "projected"
        | "not-repaying"
        | "beyond-horizon"
        | "unavailable";
    issues: string[];
}
interface LoanScenario {
    annualRateAfterYear: number;
    payoffDate: string | null;
    totalFuturePayments: number | null;
    futureInterest: number | null;
    status: LoanSimulation["status"];
}
export interface LiabilityPerformance {
    asOf: string;
    currencies: string[];
    loans: LoanPerformance[];
}

const cents = (value: number) => Math.round(value * 100) / 100;
const validAmount = (value: unknown): value is number =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1e12;
const validRate = (value: unknown): value is number =>
    validAmount(value) && value <= 100;
const timestamp = (date: string) => Date.parse(`${date}T00:00:00Z`);
const validDate = (date: string | null | undefined): date is string =>
    Boolean(
        date &&
            /^\d{4}-\d{2}-\d{2}$/.test(date) &&
            Number.isFinite(timestamp(date)) &&
            new Date(timestamp(date)).toISOString().slice(0, 10) === date,
    );

/** Month anniversaries clamp to month-end instead of rolling into the following month. */
function loanMonthDate(date: string, months: number): string {
    const source = new Date(timestamp(date));
    const year = source.getUTCFullYear(),
        month = source.getUTCMonth() + months;
    const day = Math.min(
        source.getUTCDate(),
        new Date(Date.UTC(year, month + 1, 0)).getUTCDate(),
    );

    return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

function monthsBetween(start: string, end: string): number {
    const a = new Date(timestamp(start)),
        b = new Date(timestamp(end));
    let months =
        (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
        b.getUTCMonth() -
        a.getUTCMonth();
    if (loanMonthDate(start, months) > end) months--;
    const lower = timestamp(loanMonthDate(start, months));
    const upper = timestamp(loanMonthDate(start, months + 1));

    return months + (timestamp(end) - lower) / (upper - lower);
}

function groupByLoan<T extends { liabilityId: string }>(rows: T[]) {
    const groups = new Map<string, T[]>();
    for (const row of rows) {
        const group = groups.get(row.liabilityId) ?? [];
        group.push(row);
        groups.set(row.liabilityId, group);
    }

    return groups;
}

/** Uses monthly amortization between known endpoints; inferred balances never replace observations. */
function interpolateBalance(
    first: PerformancePoint,
    last: PerformancePoint,
    date: string,
    annualRate: number,
) {
    const elapsed = monthsBetween(first.date, date),
        duration = monthsBetween(first.date, last.date);
    if (duration <= 0) return last.balance;
    const rate = annualRate / 1200;
    const fraction =
        rate === 0
            ? elapsed / duration
            : Math.expm1(elapsed * Math.log1p(rate)) /
              Math.expm1(duration * Math.log1p(rate));

    return cents(
        Math.max(0, first.balance + (last.balance - first.balance) * fraction),
    );
}

/** Align monthly scenario samples, retaining exact payoff endpoints and zero balances after payoff. */
function scenarioEnvelope(
    series: LoanSimulation["points"][],
): LoanPerformance["forecastRange"] {
    // Numerical safeguards can stop a growing debt early; its later balance is unknown.
    const completeThrough = series
        .flatMap((points) => {
            const last = points.at(-1);

            return last && last.balance > 0 ? [last.date] : [];
        })
        .sort()[0];
    const dates = [
        ...new Set(
            series.flatMap((points) => points.map((point) => point.date)),
        ),
    ]
        .filter((date) => !completeThrough || date <= completeThrough)
        .sort();
    const cursors = series.map(() => 0);

    return dates.map((date) => {
        const balances = series.map((points, index) => {
            while (
                cursors[index] + 1 < points.length &&
                points[cursors[index] + 1].date <= date
            )
                cursors[index]++;
            const first = points[cursors[index]],
                last = points[cursors[index] + 1];
            if (!last || first.date === date) return first.balance;
            const fraction =
                (timestamp(date) - timestamp(first.date)) /
                (timestamp(last.date) - timestamp(first.date));

            return cents(
                first.balance + (last.balance - first.balance) * fraction,
            );
        });

        return {
            date,
            lower: Math.min(...balances),
            upper: Math.max(...balances),
        };
    });
}

function performanceForLoan(
    loan: LiabilityPerformanceLoan,
    asOf: string,
    observations: PerformanceInputs["observations"],
    payments: PerformanceInputs["payments"],
    configuredExtra: number,
    rateHistory: RateHistoryContext | null,
): LoanPerformance {
    const issues: string[] = [];
    const original = validAmount(loan.startBalance) ? loan.startBalance : 0;
    const balance = validAmount(loan.effectiveBalance)
        ? loan.effectiveBalance
        : null;
    const rateKnown = validRate(loan.configuredInterestRate);
    const currentRate = validRate(loan.configuredInterestRate)
        ? loan.configuredInterestRate
        : 0;
    if (!rateKnown)
        issues.push(
            "Set the annual interest rate to estimate payoff and lifetime cost. Missing history currently uses straight-line balance estimates.",
        );
    if (!loan.paymentFrequencyKnown)
        issues.push(
            "Set the repayment frequency to estimate payoff and lifetime cost.",
        );
    const startDate =
        validDate(loan.startDate) && loan.startDate <= asOf
            ? loan.startDate
            : null;
    const historyStart =
        startDate && startDate < loanMonthDate(asOf, -1200)
            ? loanMonthDate(asOf, -1200)
            : startDate;
    if (historyStart !== startDate)
        issues.push(
            "History is limited to the last 100 years; lifetime cost is unavailable.",
        );
    if (!startDate)
        issues.push(
            "Add the loan start date to estimate its full history and lifetime cost.",
        );
    if (balance === null)
        issues.push(
            "The current balance is unavailable. Check the linked account's latest sync.",
        );
    const relevant = observations
        .filter(
            (row) =>
                validDate(row.date) &&
                row.date <= asOf &&
                (!historyStart || row.date >= historyStart),
        )
        .sort((a, b) => a.date.localeCompare(b.date));
    const ratePoints = relevant.filter(
        (row): row is typeof row & { interestRate: number } =>
            validRate(row.interestRate),
    );
    // A rate manually maintained today must not be presented as a historical lender observation.
    const rateAt = (date: string) => {
        let low = 0,
            high = ratePoints.length - 1;
        while (low <= high) {
            const middle = Math.floor((low + high) / 2);
            if (ratePoints[middle].date <= date) low = middle + 1;
            else high = middle - 1;
        }

        return ratePoints[Math.max(0, high)]?.interestRate ?? currentRate;
    };
    const rateDuration =
        timestamp(asOf) -
        timestamp(historyStart ?? ratePoints[0]?.date ?? asOf);
    const averageRate =
        ratePoints.length && rateDuration > 0
            ? ratePoints.reduce((total, point, index) => {
                  const from =
                      index === 0 ? (historyStart ?? point.date) : point.date;
                  const to = ratePoints[index + 1]?.date ?? asOf;

                  return (
                      total +
                      point.interestRate *
                          Math.max(0, timestamp(to) - timestamp(from))
                  );
              }, 0) / rateDuration
            : currentRate;
    const firstRate = ratePoints[0],
        lastRate = ratePoints.at(-1);
    const trendYears =
        firstRate && lastRate
            ? (timestamp(lastRate.date) - timestamp(firstRate.date)) /
              (365.25 * 86400000)
            : 0;
    const annualRateChange = 0;
    const rateEvidence = rateHistory
        ? loanRateEvidence(loan, asOf, relevant, rateHistory)
        : null;
    if (loan.rateType === "FIXED")
        issues.push(
            "The current fixed rate is held constant; a later refix or variable rate is unknown.",
        );
    else if (rateHistory && !rateEvidence)
        issues.push(
            "Uses the current rate. Historical rate scenarios require a variable-rate Australian mortgage and sufficient comparable data.",
        );
    if (rateEvidence?.stale)
        issues.push(
            `The historical rate dataset ends on ${rateEvidence.toDate}; recent rate changes may not be reflected in the scenarios.`,
        );
    if (!loan.repaymentType)
        issues.push(
            "Assumes principal-and-interest repayments; confirm the repayment type in loan details.",
        );

    const anchors = new Map<string, PerformancePoint>();
    if (historyStart && historyStart === startDate)
        anchors.set(historyStart, {
            date: historyStart,
            balance: original,
            interestRate: rateAt(historyStart),
            source: "original",
        });
    const pastPayments = payments.filter(
        (row) =>
            validDate(row.date) &&
            row.date <= asOf &&
            (!startDate || row.date >= startDate),
    );
    if (loan.balanceSource === "manual" && balance !== null) {
        let running = balance;
        const byDate = new Map<string, number>();
        for (const payment of pastPayments)
            byDate.set(
                payment.date,
                (byDate.get(payment.date) ?? 0) + payment.principal,
            );
        for (const [date, principal] of [...byDate].sort(([a], [b]) =>
            b.localeCompare(a),
        )) {
            anchors.set(date, {
                date,
                balance: cents(running),
                interestRate: rateAt(date),
                source: "payment",
            });
            running += principal;
        }
    }
    for (const row of relevant)
        if (validAmount(row.balance))
            anchors.set(row.date, {
                date: row.date,
                balance: row.balance,
                interestRate: row.interestRate ?? rateAt(row.date),
                source: "observed",
            });
    const observedTime = loan.bankObservedAt
        ? new Date(loan.bankObservedAt)
        : null;
    const observedDate =
        observedTime && Number.isFinite(observedTime.getTime())
            ? wealthToday(observedTime)
            : null;
    const balanceDate =
        loan.balanceSource === "bank" &&
        validDate(observedDate) &&
        observedDate <= asOf &&
        (!startDate || observedDate >= startDate)
            ? observedDate
            : asOf;
    if (balance !== null) {
        anchors.set(balanceDate, {
            date: balanceDate,
            balance,
            interestRate: currentRate,
            source: "observed",
        });
        if (balanceDate < asOf) {
            anchors.set(asOf, {
                date: asOf,
                balance,
                interestRate: currentRate,
                source: "carried",
            });
            issues.push(
                `Uses the latest balance from ${balanceDate}; changes since then are unknown.`,
            );
        }
    }
    const ordered = [...anchors.values()].sort((a, b) =>
        a.date.localeCompare(b.date),
    );
    const monthEndObservations = new Map<string, string>();
    for (const point of ordered)
        monthEndObservations.set(point.date.slice(0, 7), point.date);
    const dates = new Set(monthEndObservations.values());
    if (ordered[0]) dates.add(ordered[0].date);
    const from = historyStart ?? ordered[0]?.date;
    if (from) {
        for (let month = 1; month <= 1200; month++) {
            const date = loanMonthDate(from, month);
            if (date >= asOf) break;
            dates.add(date);
        }
        const yearBoundary = `${Number(asOf.slice(0, 4)) - 1}-12-31`;
        if (yearBoundary > from && yearBoundary < asOf) dates.add(yearBoundary);
    }
    let cursor = 0;
    const history: PerformancePoint[] = [];
    for (const date of [...dates].sort()) {
        while (cursor + 1 < ordered.length && ordered[cursor + 1].date <= date)
            cursor++;
        const exact = anchors.get(date),
            first = ordered[cursor],
            last = ordered[cursor + 1];
        if (exact) history.push(exact);
        else if (first && last && first.date < date)
            history.push({
                date,
                balance:
                    last.source === "carried"
                        ? last.balance
                        : interpolateBalance(first, last, date, averageRate),
                interestRate: rateAt(date),
                source: last.source === "carried" ? "carried" : "inferred",
            });
    }
    const increased = ordered.some((point, index) => {
        const previous = ordered[index - 1];
        if (!previous || point.balance <= previous.balance + 0.01) return false;
        // Lenders may post an entire month's accrued interest on one day.
        const rate = Math.max(
            previous.interestRate,
            point.interestRate,
            currentRate,
        );
        const accrued =
            previous.balance *
            Math.expm1(
                Math.log1p(rate / 1200) *
                    Math.max(1, monthsBetween(previous.date, point.date)),
            );

        return point.balance > previous.balance + accrued + 0.01;
    });
    if (increased)
        issues.push(
            "The balance increased beyond estimated interest. Additional borrowing or unrecorded costs make lifetime repayments unavailable.",
        );
    const paidInterest = new Map<string, number>();
    let recordedPastPayments = 0,
        fees = 0;
    for (const payment of pastPayments) {
        const month = payment.date.slice(0, 7);
        paidInterest.set(
            month,
            (paidInterest.get(month) ?? 0) + payment.interest,
        );
        recordedPastPayments +=
            payment.principal + payment.interest + payment.fees;
        fees += payment.fees;
    }
    const accruedInterest = new Map<string, number>();
    for (let index = 1; index < history.length; index++) {
        const first = history[index - 1],
            last = history[index];
        if (last.source === "carried") continue;
        let from = first.date;
        while (from < last.date) {
            const nextMonth = loanMonthDate(`${from.slice(0, 7)}-01`, 1);
            // biome-ignore lint/complexity/useMathMinMax: ISO dates sort lexically and coerce to NaN in Math.min.
            const to = nextMonth < last.date ? nextMonth : last.date;
            const opening = interpolateBalance(first, last, from, averageRate);
            const closing = interpolateBalance(first, last, to, averageRate);
            const amount =
                ((opening + closing) / 2) *
                (averageRate / 1200) *
                monthsBetween(from, to);
            const month = from.slice(0, 7);
            accruedInterest.set(
                month,
                (accruedInterest.get(month) ?? 0) + amount,
            );
            from = to;
        }
    }
    // A payment is not a complete interest statement. Keep the monthly estimate at least as high as recorded interest.
    let estimatedInterest = 0;
    for (const [month, amount] of accruedInterest)
        estimatedInterest += Math.max(
            0,
            amount - (paidInterest.get(month) ?? 0),
        );
    const historicalInterest = cents(
        estimatedInterest +
            [...paidInterest.values()].reduce((sum, amount) => sum + amount, 0),
    );
    const extra = validAmount(configuredExtra) ? configuredExtra : 0;
    const monthlyPayment = cents(
        (loan.minimumPayment * ANNUAL_PAYMENTS[loan.frequency]) / 12 + extra,
    );
    let status: LoanPerformance["status"] = "unavailable";
    let payoffDate: string | null = null,
        totalFuturePayments: number | null = null,
        futureInterest: number | null = null;
    let scenarios: LoanPerformance["scenarios"] = null;
    let forecastRange: LoanPerformance["forecastRange"] = [];
    let acceleration: LoanPerformance["acceleration"] = null;
    const forecast: PerformancePoint[] = [];
    const unsupported =
        loan.type === "credit" ||
        (loan.repaymentType && loan.repaymentType !== "PRINCIPAL_AND_INTEREST");
    if (unsupported)
        issues.push(
            loan.type === "credit"
                ? "Revolving credit needs a fixed repayment plan before payoff can be estimated."
                : "Interest-only repayments need future principal repayment terms before payoff can be estimated.",
        );
    if (balance === 0) {
        status = "paid-off";
        totalFuturePayments = 0;
        futureInterest = 0;
    } else if (
        balance !== null &&
        !unsupported &&
        rateKnown &&
        loan.paymentFrequencyKnown &&
        monthlyPayment >= 0.01 &&
        monthlyPayment <= 2e12
    ) {
        const settings = {
            asOf,
            balance,
            annualRate: currentRate,
            payment: loan.minimumPayment,
            frequency: loan.frequency,
            nextPaymentDate: loan.nextPaymentDate,
            extraMonthlyPayment: extra,
        };
        const baseline = simulateLoan(settings);
        status = baseline.status;
        payoffDate = baseline.payoffDate;
        totalFuturePayments = baseline.totalPayments;
        futureInterest = baseline.totalInterest;
        forecast.push(
            ...baseline.points.map((point) => ({
                ...point,
                source: "projected" as const,
            })),
        );
        if (baseline.assumedPaymentDate)
            issues.push(
                "The next repayment date is estimated from the saved cadence; add an upcoming repayment date for a more precise estimate.",
            );
        if (rateEvidence) {
            const lower = simulateLoan({
                ...settings,
                rateChange: rateEvidence.lowerChange,
            });
            const higher = simulateLoan({
                ...settings,
                rateChange: rateEvidence.higherChange,
            });
            const summary = (
                result: LoanSimulation,
                change: number,
            ): LoanScenario => ({
                annualRateAfterYear: Math.max(
                    0,
                    Math.min(100, currentRate + change),
                ),
                payoffDate: result.payoffDate,
                totalFuturePayments: result.totalPayments,
                futureInterest: result.totalInterest,
                status: result.status,
            });
            scenarios = {
                lower: summary(lower, rateEvidence.lowerChange),
                higher: summary(higher, rateEvidence.higherChange),
            };
            forecastRange = scenarioEnvelope([
                baseline.points,
                lower.points,
                higher.points,
            ]);
        }
        if (extra > 0 && baseline.payoffDate) {
            const scheduled = simulateLoan({
                ...settings,
                extraMonthlyPayment: 0,
            });
            acceleration = {
                scheduledPayoffDate: scheduled.payoffDate,
                daysSaved: scheduled.payoffDate
                    ? Math.max(
                          0,
                          Math.round(
                              (timestamp(scheduled.payoffDate) -
                                  timestamp(baseline.payoffDate)) /
                                  86400000,
                          ),
                      )
                    : null,
                interestSaved:
                    scheduled.totalInterest !== null &&
                    baseline.totalInterest !== null
                        ? cents(
                              Math.max(
                                  0,
                                  scheduled.totalInterest -
                                      baseline.totalInterest,
                              ),
                          )
                        : null,
            };
        }
        if (!payoffDate) {
            issues.push(
                status === "not-repaying"
                    ? "The repayment does not cover current interest; there is no payoff within the 50-year forecast."
                    : "This repayment and rate assumption do not clear the loan within 50 years.",
            );
        }
    } else if (balance !== null && !unsupported)
        issues.push(
            "Set a repayment amount and valid annual interest rate to estimate payoff.",
        );
    const principalRepaid =
        balance === null ? null : cents(Math.max(0, original - balance));
    const lifetimeAvailable =
        totalFuturePayments !== null &&
        balance !== null &&
        startDate &&
        historyStart === startDate &&
        !increased &&
        !unsupported &&
        rateKnown &&
        loan.paymentFrequencyKnown;

    return {
        id: loan.id,
        name: loan.name,
        currency: loan.currency,
        originalBalance: original,
        currentBalance: balance,
        principalRepaid,
        progress:
            principalRepaid === null || original <= 0
                ? null
                : Math.min(100, (principalRepaid / original) * 100),
        startDate,
        endDate: loan.endDate ?? null,
        monthlyPayment: loan.paymentFrequencyKnown ? monthlyPayment : null,
        extraMonthlyPayment: extra,
        paymentSource: extra > 0 ? "budget" : "scheduled",
        annualRate: rateKnown ? currentRate : null,
        annualRateChange,
        rateTrendYears: trendYears,
        history,
        forecast,
        historyEstimated: history.some((point) => point.source === "inferred"),
        payoffDate,
        totalFuturePayments,
        futureInterest,
        rateEvidence,
        scenarios,
        forecastRange,
        acceleration,
        estimatedLifetimePayments:
            lifetimeAvailable && totalFuturePayments !== null
                ? cents(
                      Math.max(0, original - balance) +
                          historicalInterest +
                          fees +
                          totalFuturePayments,
                  )
                : null,
        estimatedPastInterest: startDate ? cents(estimatedInterest) : null,
        recordedPastPayments: cents(recordedPastPayments),
        status,
        issues,
    };
}

/** Complete inputs are grouped once and bounded to 1,200 historical and 600 projected months per loan. Pass null to disable rate scenarios. */
export function buildLiabilityPerformance(
    inputs: PerformanceInputs,
    rateHistory: RateHistoryContext | null = {
        data: bundledRateHistory,
        source: "bundled",
    },
): LiabilityPerformance {
    if (!validDate(inputs.asOf))
        throw new Error("A valid performance date is required");
    const observations = groupByLoan(inputs.observations),
        payments = groupByLoan(inputs.payments);

    return {
        asOf: inputs.asOf,
        currencies: [
            ...new Set(inputs.loans.map((loan) => loan.currency)),
        ].sort(),
        loans: inputs.loans.map((loan) =>
            performanceForLoan(
                loan,
                inputs.asOf,
                observations.get(loan.id) ?? [],
                payments.get(loan.id) ?? [],
                inputs.monthlyExtras[loan.id] ?? 0,
                rateHistory,
            ),
        ),
    };
}
