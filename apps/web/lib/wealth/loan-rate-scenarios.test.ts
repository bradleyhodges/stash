import type { RateHistoryData } from "@repo/database/wealth/rate-history";
import { expect, it } from "vitest";

import { loanRateEvidence } from "./loan-rate-scenarios";

const points = Array.from({ length: 121 }, (_, index) => ({
    date: new Date(Date.UTC(2016, 9 + index, 0)).toISOString().slice(0, 10),
    rate: 3 + index / 10,
}));
const benchmark: RateHistoryData = {
    sourceUrl: "https://www.rba.gov.au/statistics/tables/csv/f5-data.csv",
    publishedAt: "2026-10-08",
    retrievedAt: "2026-10-13T00:00:00Z",
    series: {
        ownerOccupier: { id: "FILRHLBVS", label: "Owner-occupier", points },
        investor: {
            id: "FILRHLBVSI",
            label: "Investor",
            points: points.map((point) => ({
                ...point,
                rate: 16 - point.rate,
            })),
        },
    },
};
const loan = {
    type: "mortgage" as const,
    currency: "AUD",
    rateType: "VARIABLE" as const,
    repaymentType: "PRINCIPAL_AND_INTEREST" as const,
};
const evidence = (
    observations: { date: string; interestRate: number | null }[] = [],
) =>
    loanRateEvidence(loan, "2026-10-13", observations, {
        data: benchmark,
        source: "live",
    });

it("uses rolling annual percentage-point changes, bracketing the current-rate baseline", () => {
    expect(evidence()).toMatchObject({
        lowerChange: 0,
        higherChange: 1.2,
        sampleCount: 109,
        personalSampleCount: 0,
        stale: false,
        source: "live",
        seriesId: "FILRHLBVS",
    });
});
it("uses investor history only for a lender-reported investment mortgage", () => {
    const result = loanRateEvidence(
        {
            ...loan,
            bankLoanTerms: { loanPurpose: "INVESTMENT", observedAt: null },
        },
        "2026-10-13",
        [],
        { data: benchmark, source: "bundled" },
    );
    expect(result).toMatchObject({
        lowerChange: -1.2,
        higherChange: 0,
        seriesId: "FILRHLBVSI",
        source: "bundled",
    });
});
it("never applies Australian variable-mortgage shocks to other loan products", () => {
    for (const changed of [
        { currency: "USD" },
        { rateType: "FIXED" as const },
        { rateType: null },
        { type: "credit" as const },
        { type: "vehicle" as const },
        { repaymentType: "INTEREST_ONLY" as const },
    ])
        expect(
            loanRateEvidence({ ...loan, ...changed }, "2026-10-13", [], {
                data: benchmark,
                source: "live",
            }),
        ).toBeNull();
});
it("does not treat two sparse annual observations as continuous lender history", () => {
    expect(
        evidence([
            { date: "2024-10-13", interestRate: 1 },
            { date: "2026-10-13", interestRate: 20 },
        ])?.personalSampleCount,
    ).toBe(0);
});
it("widens historical scenarios when sufficient personal observations show larger changes", () => {
    const observed = points.slice(-25).map((point, index) => ({
        date: point.date,
        interestRate: 3 + index / 3,
    }));
    expect(evidence(observed)).toMatchObject({
        higherChange: 4,
        personalSampleCount: 13,
    });
});
it("excludes future and invalid observations and refuses gaps or insufficient benchmark history", () => {
    expect(
        evidence([
            { date: "2027-01-01", interestRate: 99 },
            { date: "2026-02-30", interestRate: 99 },
        ]),
    ).toEqual(evidence());
    const broken = {
        ...benchmark,
        series: {
            ...benchmark.series,
            ownerOccupier: {
                ...benchmark.series.ownerOccupier,
                points: points.filter((_, index) => index % 10 !== 0),
            },
        },
    };
    expect(
        loanRateEvidence(loan, "2026-10-13", [], {
            data: broken,
            source: "live",
        }),
    ).toBeNull();
    expect(
        loanRateEvidence(loan, "2016-10-13", [], {
            data: benchmark,
            source: "live",
        }),
    ).toBeNull();
});
it("labels old history and excludes all observations after the calculation date", () => {
    const result = loanRateEvidence(loan, "2027-03-13", [], {
        data: benchmark,
        source: "bundled",
    });
    expect(result?.stale).toBe(true);
    expect(result?.toDate).toBe("2026-09-30");
    const earlier = loanRateEvidence(loan, "2025-03-13", [], {
        data: benchmark,
        source: "bundled",
    });
    expect(earlier?.toDate).toBe("2025-02-28");
    expect(earlier?.higherChange).toBe(1.2);
});
