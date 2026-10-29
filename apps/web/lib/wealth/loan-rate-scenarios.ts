import type { RateHistoryData } from "@repo/database/wealth/rate-history";

import type { Liability } from "./types";

export interface RateHistoryContext {
    data: RateHistoryData;
    source: "live" | "bundled";
}

export interface LoanRateEvidence {
    lowerChange: number;
    higherChange: number;
    sampleCount: number;
    personalSampleCount: number;
    fromDate: string;
    toDate: string;
    publishedAt: string;
    sourceUrl: string;
    seriesId: string;
    label: string;
    source: "live" | "bundled";
    stale: boolean;
}

interface RatePoint {
    date: string;
    rate: number;
}
type Loan = Pick<
    Liability,
    "currency" | "type" | "rateType" | "repaymentType" | "bankLoanTerms"
>;
const monthIndex = (date: string) =>
    Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const validDate = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
const rounded = (value: number) => Math.round(value * 1e6) / 1e6;

function monthlyPoints(points: RatePoint[], asOf: string): RatePoint[] {
    const months = new Map<number, RatePoint>();
    const from = monthIndex(asOf) - 121;
    for (const point of points) {
        if (
            !validDate(point.date) ||
            point.date > asOf ||
            !Number.isFinite(point.rate) ||
            point.rate < 0 ||
            point.rate > 100
        )
            continue;
        const month = monthIndex(point.date);
        if (month < from) continue;
        const previous = months.get(month);
        if (!previous || point.date > previous.date) months.set(month, point);
    }

    return [...months.values()]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-121);
}

/** Every annual change requires all thirteen monthly observations; gaps are never filled with invented rates. */
function annualChanges(points: RatePoint[]) {
    const changes: number[] = [];
    let consecutive = 0;
    for (let index = 0; index < points.length; index++) {
        consecutive =
            index > 0 &&
            monthIndex(points[index].date) ===
                monthIndex(points[index - 1].date) + 1
                ? consecutive + 1
                : 1;
        if (consecutive >= 13)
            changes.push(points[index].rate - points[index - 12].rate);
    }

    return changes.sort((a, b) => a - b);
}

function quantile(sorted: number[], probability: number) {
    const position = (sorted.length - 1) * probability;
    const lower = Math.floor(position),
        upper = Math.ceil(position);

    return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

/** Empirical sensitivity cases, not a probability forecast of this borrower's future rate. */
export function loanRateEvidence(
    loan: Loan,
    asOf: string,
    observations: { date: string; interestRate: number | null }[],
    context: RateHistoryContext,
): LoanRateEvidence | null {
    if (
        loan.currency !== "AUD" ||
        loan.type !== "mortgage" ||
        loan.rateType !== "VARIABLE" ||
        loan.repaymentType === "INTEREST_ONLY" ||
        !validDate(asOf)
    )
        return null;
    const series =
        loan.bankLoanTerms?.loanPurpose === "INVESTMENT"
            ? context.data.series.investor
            : context.data.series.ownerOccupier;
    const points = monthlyPoints(series.points, asOf);
    const changes = annualChanges(points);
    if (changes.length < 48) return null;
    const ownPoints = monthlyPoints(
        observations.flatMap((point) =>
            point.interestRate === null
                ? []
                : [{ date: point.date, rate: point.interestRate }],
        ),
        asOf,
    );
    const ownChanges = annualChanges(ownPoints);
    const personal = ownChanges.length >= 13 ? ownChanges : [];

    return {
        lowerChange: rounded(
            Math.min(
                0,
                quantile(changes, 0.1),
                personal.length ? quantile(personal, 0.1) : 0,
            ),
        ),
        higherChange: rounded(
            Math.max(
                0,
                quantile(changes, 0.9),
                personal.length ? quantile(personal, 0.9) : 0,
            ),
        ),
        sampleCount: changes.length,
        personalSampleCount: personal.length,
        fromDate: points[0].date,
        toDate: points[points.length - 1].date,
        publishedAt: context.data.publishedAt,
        sourceUrl: context.data.sourceUrl,
        seriesId: series.id,
        label: series.label,
        source: context.source,
        stale:
            monthIndex(asOf) - monthIndex(points[points.length - 1].date) > 3,
    };
}
