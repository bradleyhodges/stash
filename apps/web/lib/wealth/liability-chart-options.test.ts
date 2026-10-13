import { expect, it } from "vitest";
import {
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
