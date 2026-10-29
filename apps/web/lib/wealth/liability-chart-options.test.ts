import { expect, it } from "vitest";

import {
    loanBalanceSegments,
    loanChartColour,
    progressChartOptions,
} from "./liability-chart-options";
import { buildLiabilityPerformance } from "./liability-performance";

const performance = buildLiabilityPerformance({
    asOf: "2026-10-13",
    loans: [
        {
            id: "one",
            name: "<img src=x onerror=alert(1)>",
            currency: "AUD",
            type: "personal",
            startBalance: 1200,
            currentBalance: 1000,
            effectiveBalance: 1000,
            interestRate: 0,
            configuredInterestRate: 0,
            paymentFrequencyKnown: true,
            minimumPayment: 100,
            frequency: "month",
            linkedAccountId: null,
            balanceSource: "manual",
            bankObservedAt: null,
            bankFreshness: null,
            startDate: "2025-01-01",
        },
    ],
    observations: [],
    payments: [],
    monthlyExtras: {},
});
it("splits the current year into the dashed outlook and retains actual provenance", () => {
    const options = progressChartOptions(
        performance.loans,
        performance.asOf,
        false,
    );
    expect(options.series[0].data.at(-1)?.value[0]).toBe("2025-12-31");
    expect(options.series[1].data[0].value[0]).toBe("2025-12-31");
    expect(options.series[1].lineStyle.type).toBe("dashed");
    expect(
        options.series[1].data.find((point) => point.value[0] === "2026-10-13")
            ?.source,
    ).toBe("observed");
    expect(options.series[1].data.at(-1)?.value[1]).toBe(0);
    expect(options.series[0].areaStyle.color.colorStops.at(-1)?.color).toMatch(
        /00$/,
    );
});
it("escapes loan names in chart tooltips", () => {
    const options = progressChartOptions(
        performance.loans,
        performance.asOf,
        false,
    );
    const html = options.tooltip.formatter([
        {
            seriesName: performance.loans[0].name,
            data: options.series[0].data[0],
            color: "red",
        },
    ]);
    const colour = loanChartColour(performance.loans[0].id, false);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html.indexOf(`background:${colour}`)).toBeGreaterThan(-1);
    expect(html.indexOf(`background:${colour}`)).toBeLessThan(
        html.indexOf("&lt;img"),
    );
});
it("keeps loan colours stable across filtering", () => {
    expect(loanChartColour("one", false)).toBe(
        loanChartColour(performance.loans[0].id, false),
    );
});
it("stacks non-overlapping amounts to the estimated lifetime total", () => {
    const result = loanBalanceSegments({
        ...performance.loans[0],
        originalBalance: 12000,
        currentBalance: 5000,
        estimatedLifetimePayments: 16000,
    });
    expect(result).toMatchObject({
        currentBalance: 5000,
        paidDown: 7000,
        interestAndFees: 4000,
    });
    expect(
        (result.currentBalance ?? 0) +
            (result.paidDown ?? 0) +
            (result.interestAndFees ?? 0),
    ).toBe(16000);
    expect(
        loanBalanceSegments({
            ...performance.loans[0],
            currentBalance: null,
            estimatedLifetimePayments: null,
        }),
    ).toMatchObject({
        currentBalance: null,
        paidDown: null,
        interestAndFees: null,
    });
});
it("limits loans without a payoff to a short visible outlook", () => {
    const loan = {
        ...performance.loans[0],
        status: "not-repaying" as const,
        forecast: [
            {
                date: "2027-10-13",
                balance: 5000,
                interestRate: 5,
                source: "projected" as const,
            },
            {
                date: "2076-10-13",
                balance: 5000000,
                interestRate: 5,
                source: "projected" as const,
            },
        ],
    };
    const options = progressChartOptions([loan], performance.asOf, false);
    expect(options.series[1].data.at(-1)?.value[0]).toBe("2027-10-13");
});
it("stacks scenario bounds by matching dates and shows the actual range in tooltips", () => {
    const loan = {
        ...performance.loans[0],
        scenarios: {
            lower: {
                annualRateAfterYear: 3,
                payoffDate: "2027-08-13",
                totalFuturePayments: 1200,
                futureInterest: 200,
                status: "projected" as const,
            },
            higher: {
                annualRateAfterYear: 7,
                payoffDate: "2027-12-13",
                totalFuturePayments: 1400,
                futureInterest: 400,
                status: "projected" as const,
            },
        },
        forecastRange: [
            { date: "2026-10-13", lower: 1000, upper: 1000 },
            { date: "2026-11-13", lower: 800, upper: 950 },
            { date: "2027-12-13", lower: 0, upper: 0 },
        ],
    };
    const options = progressChartOptions([loan], performance.asOf, false);
    const base = options.series[2],
        band = options.series[3];
    expect(base.data.map((point) => point.value[0])).toEqual(
        band.data.map((point) => point.value[0]),
    );
    expect(base.data[1].value[1] + band.data[1].value[1]).toBe(950);
    const html = options.tooltip.formatter([
        {
            seriesName: loan.name,
            data: options.series[1].data.find(
                (point) => point.value[0] === "2026-11-13",
            ),
        },
        { seriesName: loan.name, data: base.data[1] },
        { seriesName: loan.name, data: band.data[1] },
    ]);
    expect(html.match(/Historical rate cases/g)).toHaveLength(1);
    expect(html).toContain("800");
    expect(html).toContain("950");
    expect(html).not.toContain("150");
    expect(html).not.toContain("<img");
    const tail = options.tooltip.formatter([
        { seriesName: loan.name, data: band.data.at(-1) },
    ]);
    expect(tail).toContain("Historical rate cases");
});
it("bounds the visible scenario envelope when a higher rate never pays off", () => {
    const scenario = {
        annualRateAfterYear: 9,
        payoffDate: null,
        totalFuturePayments: null,
        futureInterest: null,
        status: "not-repaying" as const,
    };
    const loan = {
        ...performance.loans[0],
        scenarios: { lower: scenario, higher: scenario },
        forecastRange: [
            { date: "2027-10-13", lower: 0, upper: 1000 },
            { date: "2076-10-13", lower: 0, upper: 10000000 },
        ],
    };
    const options = progressChartOptions([loan], performance.asOf, true);
    expect(options.series[3].data).toHaveLength(1);
});
it("retains a payoff scheduled today after the observed opening balance", () => {
    const loan = {
        ...performance.loans[0],
        payoffDate: performance.asOf,
        forecast: [
            {
                date: performance.asOf,
                balance: 1000,
                interestRate: 0,
                source: "projected" as const,
            },
            {
                date: performance.asOf,
                balance: 0,
                interestRate: 0,
                source: "projected" as const,
            },
        ],
    };
    const options = progressChartOptions([loan], performance.asOf, false);
    expect(options.series[1].data.at(-1)?.value).toEqual([performance.asOf, 0]);
    expect(options.series[1].data.at(-2)?.source).toBe("observed");
});
