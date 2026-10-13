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
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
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
