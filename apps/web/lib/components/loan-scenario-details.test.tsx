import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";

import { LiabilityPerformanceDetails } from "../../app/components/wealth/liabilities/liability-performance-details";
import type { LoanPerformance } from "../wealth/liability-performance";

const loan: LoanPerformance = {
    id: "home",
    name: "Home loan",
    currency: "AUD",
    originalBalance: 120000,
    currentBalance: 100000,
    principalRepaid: 20000,
    progress: 1 / 6,
    startDate: "2024-01-01",
    endDate: "2050-01-01",
    monthlyPayment: 1000,
    extraMonthlyPayment: 100,
    paymentSource: "budget",
    annualRate: 6,
    annualRateChange: 0,
    rateTrendYears: 0,
    history: [],
    forecast: [],
    forecastRange: [],
    historyEstimated: false,
    payoffDate: "2040-01-01",
    totalFuturePayments: 130000,
    futureInterest: 30000,
    estimatedLifetimePayments: 155000,
    estimatedPastInterest: 5000,
    recordedPastPayments: 25000,
    status: "projected",
    issues: [],
    rateEvidence: {
        lowerChange: -1,
        higherChange: 2,
        sampleCount: 109,
        personalSampleCount: 13,
        fromDate: "2016-09-30",
        toDate: "2026-09-30",
        publishedAt: "2026-10-07",
        sourceUrl: "https://www.rba.gov.au/statistics/tables/csv/f5-data.csv",
        seriesId: "FILRHLBVS",
        label: "RBA standard variable housing rate — owner-occupier",
        source: "bundled",
        stale: true,
    },
    scenarios: {
        lower: {
            annualRateAfterYear: 5,
            payoffDate: "2038-01-01",
            totalFuturePayments: 120000,
            futureInterest: 20000,
            status: "projected",
        },
        higher: {
            annualRateAfterYear: 8,
            payoffDate: "2043-01-01",
            totalFuturePayments: 145000,
            futureInterest: 45000,
            status: "projected",
        },
    },
    acceleration: {
        interestSaved: 2000,
        daysSaved: 730,
        scheduledPayoffDate: "2042-01-01",
    },
};

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});
async function render(loans: LoanPerformance[] = [loan]) {
    await act(async () =>
        root.render(
            <LiabilityPerformanceDetails loans={loans} asOf="2026-10-13" />,
        ),
    );
}

it("keeps the current-rate baseline and scenario payoff dates in the assumptions disclosure", async () => {
    await render();
    expect(container.querySelector("details")?.open).toBe(false);
    expect(container.querySelector("dl")?.textContent).toContain(
        "Payoff at current rate1 Jan 2040",
    );
    expect(
        [...container.querySelectorAll("tbody tr")].map(
            (row) => row.children[2]?.textContent,
        ),
    ).toEqual(["1 Jan 2038", "1 Jan 2040", "1 Jan 2043"]);
    expect(container.querySelector("summary")?.textContent).toBe(
        "Loan estimates and assumptions",
    );
});

it("exposes lower/current/higher payoff and interest in an accessible table", async () => {
    await render();
    const table = container.querySelector("table");
    expect(table?.querySelector("caption")?.textContent).toContain("Home loan");
    expect(
        [...(table?.querySelectorAll('tbody th[scope="row"]') ?? [])].map(
            (cell) => cell.textContent,
        ),
    ).toEqual(["Lower rate", "Current rate", "Higher rate"]);
    expect(table?.textContent).toContain("5.00%");
    expect(table?.textContent).toContain("6.00%");
    expect(table?.textContent).toContain("8.00%");
    expect(table?.textContent).toContain("$20,000.00");
    expect(table?.textContent).toContain("$30,000.00");
    expect(table?.textContent).toContain("$45,000.00");
    expect(container.textContent).not.toContain("±2 points a year");
});

it("discloses source dates, rolling samples, fallback freshness and personal history", async () => {
    await render();
    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toBe(loan.rateEvidence?.sourceUrl);
    expect(link?.textContent).toContain("RBA");
    expect(container.textContent).toContain("7 Oct 2026");
    expect(container.textContent).toContain("30 Sept 2016");
    expect(container.textContent).toContain("30 Sept 2026");
    expect(container.textContent).toContain("109 rolling 12-month changes");
    expect(container.textContent).toContain("13 changes from this loan");
    expect(container.textContent).toContain("Bundled source copy");
    expect(container.textContent).toContain("more than three months old");
    expect(container.textContent).toContain("10th and 90th percentiles");
    expect(container.textContent).toContain("first 365 days");
    expect(container.textContent).toContain(
        "not a probability forecast or confidence interval",
    );
});

it("shows Budget savings against the same current-rate plan without the extra", async () => {
    await render();
    expect(container.textContent).toContain("$100.00 monthly Budget extra");
    expect(container.textContent).toContain("$2,000.00 in future interest");
    expect(container.textContent).toContain("about 2 years");
    expect(container.textContent).toContain("without the extra");
});

it("keeps missing scenario payoffs and savings unavailable without inventing a range", async () => {
    if (!loan.scenarios) throw new Error("Scenario fixture is required");
    await render([
        {
            ...loan,
            scenarios: {
                ...loan.scenarios,
                higher: {
                    ...loan.scenarios.higher,
                    payoffDate: null,
                    futureInterest: null,
                    totalFuturePayments: null,
                    status: "not-repaying",
                },
            },
            acceleration: {
                interestSaved: null,
                daysSaved: null,
                scheduledPayoffDate: null,
            },
        },
    ]);
    expect(container.querySelector("table")?.textContent).toContain(
        "Not repaying",
    );
    expect(container.querySelector("table")?.textContent).toContain(
        "Not available",
    );
    const higher = container.querySelector("tbody tr:last-child");
    expect(
        [...(higher?.children ?? [])].map((cell) => cell.textContent),
    ).toEqual(["Higher rate", "8.00%", "Not repaying", "Not available"]);
    expect(container.textContent).not.toContain("1 Jan 2043");
    expect(container.textContent).toContain(
        "Without the extra, no payoff is projected within 50 years",
    );
    expect(container.textContent).not.toContain("$0.00 in future interest");
});

it("omits historical cases for an ineligible loan and keeps recorded-history limitations", async () => {
    await render([
        {
            ...loan,
            rateEvidence: null,
            scenarios: null,
            acceleration: null,
            historyEstimated: true,
            issues: [
                "The current fixed rate is held constant; a later refix or variable rate is unknown.",
            ],
        },
    ]);
    expect(container.querySelector("table")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("held constant");
    expect(container.textContent).toContain(
        "Missing history is reconstructed between recorded balances",
    );
    expect(container.textContent).toContain(
        "Future fees, offsets, redraws, refinancing and fixed-rate expiry",
    );
    expect(container.textContent).toContain("actual/365");
    expect(container.textContent).toContain("posted monthly");
    expect(container.textContent).toContain("calculation-date anniversaries");
    expect(container.textContent).toContain(
        "interest already accrued but not yet posted are unknown",
    );
    expect(container.textContent).toContain("not a lender quote");
});

it("keeps each loan's payoff at its own current rate without inventing historical scenarios", async () => {
    await render([
        loan,
        {
            ...loan,
            id: "other",
            name: "Other loan",
            payoffDate: "2045-01-01",
            rateEvidence: null,
            scenarios: null,
            acceleration: null,
        },
    ]);
    const other = container.querySelector('[aria-label="Other loan estimate"]');
    expect(other?.querySelector("dl")?.textContent).toContain(
        "Payoff at current rate1 Jan 2045",
    );
    expect(other?.querySelector("table")).toBeNull();
    expect(container.querySelectorAll("table")).toHaveLength(1);
});

it("does not claim a portfolio payoff when another loan cannot be estimated", async () => {
    await render([
        loan,
        {
            ...loan,
            id: "other",
            name: "Other loan",
            status: "unavailable",
            payoffDate: null,
            rateEvidence: null,
            scenarios: null,
            acceleration: null,
        },
    ]);
    const other = container.querySelector('[aria-label="Other loan estimate"]');
    expect(other?.querySelector("dl")?.textContent).toContain(
        "Payoff at current rateNot available",
    );
    expect(other?.querySelector("table")).toBeNull();
    expect(
        container.querySelector('[aria-label="Home loan estimate"] dl')
            ?.textContent,
    ).toContain("Payoff at current rate1 Jan 2040");
});
