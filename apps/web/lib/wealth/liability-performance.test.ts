import { describe, expect, it } from "vitest";
import {
    buildLiabilityPerformance,
    type PerformanceInputs,
} from "./liability-performance";

const inputs = (
    overrides: Partial<PerformanceInputs> = {},
): PerformanceInputs => ({
    asOf: "2026-10-13",
    loans: [
        {
            id: "loan",
            name: "Home loan",
            currency: "AUD",
            type: "mortgage",
            startBalance: 12000,
            currentBalance: 6000,
            effectiveBalance: 6000,
            interestRate: 0,
            configuredInterestRate: 0,
            paymentFrequencyKnown: true,
            minimumPayment: 500,
            frequency: "month",
            linkedAccountId: null,
            balanceSource: "manual",
            bankObservedAt: null,
            bankFreshness: null,
            startDate: "2025-10-13",
            repaymentType: "PRINCIPAL_AND_INTEREST",
            rateType: "VARIABLE",
        },
    ],
    observations: [],
    payments: [],
    monthlyExtras: {},
    ...overrides,
});
const calculate = (value = inputs()) =>
    buildLiabilityPerformance(value).loans[0];

describe("liability performance", () => {
    it("withholds missing rates and cadences instead of treating them as zero or monthly", () => {
        const value = inputs();
        value.loans[0].configuredInterestRate = null;
        expect(calculate(value)).toMatchObject({
            annualRate: null,
            payoffDate: null,
            estimatedLifetimePayments: null,
            status: "unavailable",
        });
        value.loans[0].configuredInterestRate = 0;
        value.loans[0].paymentFrequencyKnown = false;
        expect(calculate(value)).toMatchObject({
            monthlyPayment: null,
            payoffDate: null,
            estimatedLifetimePayments: null,
            status: "unavailable",
        });
    });
    it("reconstructs monthly history between original and current balances", () => {
        const result = calculate();
        expect(result.history[0]).toMatchObject({
            date: "2025-10-13",
            balance: 12000,
            source: "original",
        });
        expect(result.history.at(-1)).toMatchObject({
            date: "2026-10-13",
            balance: 6000,
        });
        expect(
            result.history.find((point) => point.date === "2026-04-13")
                ?.balance,
        ).toBeCloseTo(9000, 0);
        expect(result.historyEstimated).toBe(true);
        expect(result.principalRepaid).toBe(6000);
        expect(result.progress).toBe(50);
    });
    it("pays off a zero-interest loan with a partial final payment", () => {
        const value = inputs();
        value.loans[0].minimumPayment = 1100;
        const result = calculate(value);
        expect(result.payoffDate).toBe("2027-04-13");
        expect(result.totalFuturePayments).toBe(6000);
        expect(result.estimatedLifetimePayments).toBe(12000);
        expect(result.forecast.at(-1)?.balance).toBe(0);
    });
    it("uses the configured accelerated budget exactly once", () => {
        const result = calculate(inputs({ monthlyExtras: { loan: 500 } }));
        expect(result.monthlyPayment).toBe(1000);
        expect(result.paymentSource).toBe("budget");
        expect(result.payoffDate).toBe("2027-04-13");
    });
    it("annualizes fortnightly repayments", () => {
        const value = inputs();
        value.loans[0].frequency = "fortnight";
        expect(calculate(value).monthlyPayment).toBeCloseTo(1083.33, 2);
    });
    it("preserves observed anchors and does not borrow another loan's history", () => {
        const result = calculate(
            inputs({
                observations: [
                    {
                        liabilityId: "loan",
                        date: "2026-04-13",
                        balance: 8000,
                        interestRate: 6,
                    },
                    {
                        liabilityId: "another",
                        date: "2026-04-13",
                        balance: 1,
                        interestRate: 99,
                    },
                ],
            }),
        );
        expect(
            result.history.find((point) => point.date === "2026-04-13"),
        ).toMatchObject({ balance: 8000, source: "observed" });
        expect(result.history.at(-1)?.balance).toBe(6000);
    });
    it("uses compound-interest interpolation instead of a straight balance line", () => {
        const value = inputs();
        value.loans[0].configuredInterestRate =
            value.loans[0].interestRate = 12;
        const result = calculate(value);
        const middle = result.history.find(
            (point) => point.date === "2026-04-13",
        );
        expect(middle?.balance).toBeGreaterThan(9000);
        expect(result.estimatedPastInterest).toBeGreaterThan(900);
        expect(result.estimatedLifetimePayments).toBeGreaterThan(12000);
    });
    it("annualizes an observed variable-rate trend and changes it only after each projection year", () => {
        const value = inputs({
            observations: [
                {
                    liabilityId: "loan",
                    date: "2025-10-13",
                    balance: 12000,
                    interestRate: 4,
                },
                {
                    liabilityId: "loan",
                    date: "2026-10-13",
                    balance: 6000,
                    interestRate: 5,
                },
            ],
        });
        value.loans[0].configuredInterestRate = value.loans[0].interestRate = 5;
        value.loans[0].minimumPayment = 100;
        const result = calculate(value);
        expect(result.annualRateChange).toBeCloseTo(1, 2);
        expect(result.forecast[12].interestRate).toBe(5);
        expect(result.forecast[13].interestRate).toBeCloseTo(6, 2);
    });
    it("holds fixed and sparsely observed rates constant", () => {
        const value = inputs({
            observations: [
                {
                    liabilityId: "loan",
                    date: "2026-09-13",
                    balance: 6500,
                    interestRate: 4,
                },
                {
                    liabilityId: "loan",
                    date: "2026-10-13",
                    balance: 6000,
                    interestRate: 6,
                },
            ],
        });
        value.loans[0].configuredInterestRate = value.loans[0].interestRate = 6;
        expect(calculate(value).annualRateChange).toBe(0);
        value.observations[0].date = "2025-09-13";
        value.loans[0].rateType = "FIXED";
        expect(calculate(value).annualRateChange).toBe(0);
    });
    it("withholds finite payoff and lifetime costs when payments cannot clear the loan", () => {
        const value = inputs();
        value.loans[0].configuredInterestRate =
            value.loans[0].interestRate = 12;
        value.loans[0].minimumPayment = 10;
        const result = calculate(value);
        expect(result.status).toBe("not-repaying");
        expect(result.payoffDate).toBeNull();
        expect(result.estimatedLifetimePayments).toBeNull();
        expect(result.forecast.length).toBeLessThanOrEqual(601);
    });
    it("does not claim a zero balance when the linked balance is unavailable", () => {
        const value = inputs();
        value.loans[0].effectiveBalance = null;
        expect(calculate(value)).toMatchObject({
            currentBalance: null,
            payoffDate: null,
            estimatedLifetimePayments: null,
            status: "unavailable",
        });
    });
    it("does not invent a start date for legacy loans", () => {
        const value = inputs();
        value.loans[0].startDate = null;
        const result = calculate(value);
        expect(result.estimatedLifetimePayments).toBeNull();
        expect(result.issues.join(" ")).toMatch(/start date/i);
        expect(result.history[0].date).toBe("2026-10-13");
        expect(result.payoffDate).toBeTruthy();
    });
    it.each(["credit", "interest-only"])(
        "withholds unsupported %s projections",
        (kind) => {
            const value = inputs();
            if (kind === "credit") value.loans[0].type = "credit";
            else value.loans[0].repaymentType = "INTEREST_ONLY";
            expect(calculate(value).status).toBe("unavailable");
        },
    );
    it("keeps a stale bank observation on its actual date", () => {
        const value = inputs();
        Object.assign(value.loans[0], {
            balanceSource: "bank",
            bankObservedAt: "2026-09-13T03:00:00Z",
        });
        const result = calculate(value);
        expect(
            result.history.find((point) => point.date === "2026-09-13")?.source,
        ).toBe("observed");
        expect(result.history.at(-1)?.source).toBe("carried");
        expect(result.issues.join(" ")).toMatch(/latest balance/i);
    });
    it("uses the reporting timezone for bank observations around midnight", () => {
        const value = inputs({
            observations: [
                {
                    liabilityId: "loan",
                    date: "2026-10-13",
                    balance: 6000,
                    interestRate: 0,
                },
            ],
        });
        Object.assign(value.loans[0], {
            balanceSource: "bank",
            bankObservedAt: "2026-10-12T20:00:00Z",
        });
        const result = calculate(value);
        expect(result.history.at(-1)?.source).toBe("observed");
        expect(
            result.history.some((point) => point.date === "2026-10-12"),
        ).toBe(false);
        expect(result.issues.join(" ")).not.toMatch(/latest balance/i);
    });
    it("does not erase estimated interest when a partial or fee-only payment is recorded", () => {
        const value = inputs();
        Object.assign(value.loans[0], {
            startBalance: 100000,
            effectiveBalance: 100000,
            interestRate: 12,
            configuredInterestRate: 12,
            minimumPayment: 2000,
            balanceSource: "bank",
        });
        const baseline = calculate(value);
        for (const interest of [0, 5]) {
            value.payments = [
                {
                    liabilityId: "loan",
                    date: "2026-04-13",
                    principal: 0,
                    interest,
                    fees: 10,
                },
            ];
            const result = calculate(value);
            expect(result.estimatedLifetimePayments).toBeCloseTo(
                (baseline.estimatedLifetimePayments ?? 0) + 10,
                2,
            );
        }
    });
    it("uses recorded interest and fees instead of estimating those payment months twice", () => {
        const value = inputs({
            payments: [
                {
                    liabilityId: "loan",
                    date: "2026-04-13",
                    principal: 500,
                    interest: 50,
                    fees: 10,
                },
            ],
        });
        const result = calculate(value);
        expect(result.recordedPastPayments).toBe(560);
        expect(result.estimatedLifetimePayments).toBe(12060);
    });
    it("does not provide a lifetime cost for balances that increased through borrowing", () => {
        const value = inputs({
            observations: [
                {
                    liabilityId: "loan",
                    date: "2026-04-13",
                    balance: 15000,
                    interestRate: 0,
                },
            ],
        });
        expect(calculate(value).estimatedLifetimePayments).toBeNull();
        expect(calculate(value).issues.join(" ")).toMatch(/increased/i);
    });
    it("allows normal monthly interest postings between repayments", () => {
        const value = inputs({
            observations: [
                {
                    liabilityId: "loan",
                    date: "2026-09-29",
                    balance: 100000,
                    interestRate: 6,
                },
                {
                    liabilityId: "loan",
                    date: "2026-09-30",
                    balance: 100500,
                    interestRate: 6,
                },
            ],
        });
        Object.assign(value.loans[0], {
            startBalance: 120000,
            effectiveBalance: 99000,
            configuredInterestRate: 6,
            interestRate: 6,
            minimumPayment: 2000,
            balanceSource: "bank",
        });
        expect(calculate(value).estimatedLifetimePayments).not.toBeNull();
    });
    it("keeps currencies separate and includes every loan", () => {
        const value = inputs();
        value.loans.push({ ...value.loans[0], id: "usd", currency: "USD" });
        const result = buildLiabilityPerformance(value);
        expect(result.currencies).toEqual(["AUD", "USD"]);
        expect(result.loans).toHaveLength(2);
    });
    it("handles an already-paid loan without requiring future payments", () => {
        const value = inputs();
        Object.assign(value.loans[0], {
            effectiveBalance: 0,
            minimumPayment: 0,
        });
        const result = calculate(value);
        expect(result.status).toBe("paid-off");
        expect(result.totalFuturePayments).toBe(0);
        expect(result.progress).toBe(100);
    });
    it("inserts the prior year boundary so forecasts include the current year", () => {
        expect(
            calculate().history.some((point) => point.date === "2025-12-31"),
        ).toBe(true);
    });
});
