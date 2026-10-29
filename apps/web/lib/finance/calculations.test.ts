import { describe, expect, it } from "vitest";

import {
    addCalendarMonths,
    annualise,
    heldOverTwelveMonths,
    parseDateOnly,
} from "./dates";
import { calculateFifo, type FifoTrade } from "./fifo";
import { type FireScenario, projectFire } from "./fire";
import { projectLoanPayoff } from "./loan";

describe("date and frequency arithmetic", () => {
    it("rejects rolled-over dates and converts nominal frequencies", () => {
        expect(() => parseDateOnly("2025-02-29")).toThrow();
        expect(() => parseDateOnly("2024-04-31")).toThrow();
        expect(annualise(10, "fortnight")).toBe(260);
        expect(annualise(10, "month")).toBe(120);
    });
    it("keeps the original end-of-month anchor across leap years", () => {
        expect(addCalendarMonths("2024-01-31", 1)).toBe("2024-02-29");
        expect(addCalendarMonths("2024-01-31", 2)).toBe("2024-03-31");
        expect(addCalendarMonths("2024-02-29", 12)).toBe("2025-02-28");
    });
    it("excludes acquisition/disposal days from the 12-month holding period", () => {
        expect(heldOverTwelveMonths("2024-02-02", "2025-02-02")).toBe(false);
        expect(heldOverTwelveMonths("2024-02-02", "2025-02-03")).toBe(true);
        expect(heldOverTwelveMonths("2024-02-29", "2025-02-28")).toBe(false);
        expect(heldOverTwelveMonths("2024-02-29", "2025-03-01")).toBe(true);
    });
});

describe("loan payoff", () => {
    it("normalises recurring fees to cents before balance arithmetic", () => {
        expect(
            projectLoanPayoff({
                principal: 10,
                annualRate: 0,
                monthlyPayment: 20,
                monthlyFee: 1.234,
            }),
        ).toMatchObject({
            status: "paid-off",
            totalFees: 1.23,
            totalPaid: 11.23,
            remainingBalance: 0,
        });
    });
    it("handles zero principal without fees and zero-rate partial final payments", () => {
        expect(
            projectLoanPayoff({
                principal: 0,
                annualRate: 5,
                monthlyPayment: 0,
                monthlyFee: 10,
            }),
        ).toMatchObject({ status: "paid-off", months: 0, totalPaid: 0 });
        const result = projectLoanPayoff({
            principal: 1000,
            annualRate: 0,
            monthlyPayment: 300,
        });
        expect(result).toMatchObject({
            status: "paid-off",
            months: 4,
            totalPaid: 1000,
            totalInterest: 0,
        });
        expect(result.schedule[3].payment).toBe(100);
    });
    it("charges interest and fees before each monthly repayment", () => {
        const result = projectLoanPayoff({
            principal: 1000,
            annualRate: 12,
            monthlyPayment: 600,
            monthlyFee: 5,
        });
        expect(result).toMatchObject({
            months: 2,
            totalInterest: 14.15,
            totalFees: 10,
            totalPaid: 1024.15,
            remainingBalance: 0,
        });
        expect(result.schedule[0].principal).toBe(585);
    });
    it("reports negative and zero amortisation instead of looping", () => {
        expect(
            projectLoanPayoff({
                principal: 1000,
                annualRate: 12,
                monthlyPayment: 9,
            }),
        ).toMatchObject({
            status: "non-amortising",
            months: null,
            remainingBalance: 1001,
        });
        expect(
            projectLoanPayoff({
                principal: 1000,
                annualRate: 0,
                monthlyPayment: 10,
                monthlyFee: 10,
            }).status,
        ).toBe("non-amortising");
    });
    it("bounds the horizon and rejects malformed values", () => {
        expect(
            projectLoanPayoff({
                principal: 1000,
                annualRate: 0,
                monthlyPayment: 1,
                maxMonths: 2,
            }),
        ).toMatchObject({
            status: "horizon",
            months: null,
            remainingBalance: 998,
        });
        expect(() =>
            projectLoanPayoff({
                principal: Number.NaN,
                annualRate: 0,
                monthlyPayment: 1,
            }),
        ).toThrow();
        expect(() =>
            projectLoanPayoff({
                principal: 1000,
                annualRate: 0,
                monthlyPayment: 1,
                maxMonths: 1201,
            }),
        ).toThrow();
    });
});

const fire: FireScenario = {
    accessiblePortfolio: 0,
    annualSaving: 10_000,
    annualExpenses: 4000,
    nominalReturn: 0,
    inflation: 0,
    withdrawalRate: 4,
    currentAge: 30,
    targetAge: 40,
    maxYears: 20,
};
describe("FIRE projection", () => {
    it("handles zero growth and end-of-year contributions", () => {
        expect(projectFire(fire)).toMatchObject({
            yearsToFire: 10,
            targetPortfolio: 100_000,
            realReturn: 0,
            atTargetAge: { accessible: 100_000 },
        });
    });
    it("calculates exact real returns, including negative growth", () => {
        const result = projectFire({
            ...fire,
            accessiblePortfolio: 1000,
            annualSaving: 0,
            nominalReturn: 2,
            inflation: 5,
        });
        expect(result.realReturn).toBeCloseTo(1.02 / 1.05 - 1);
        expect(result.trajectory[1].accessible).toBeCloseTo(
            (1000 * 1.02) / 1.05,
        );
        expect(result.yearsToFire).toBeNull();
    });
    it("keeps even large super balances out of accessible FIRE", () => {
        const result = projectFire({
            ...fire,
            annualSaving: 0,
            superBalance: 1_000_000,
            annualSuperContribution: 1000,
        });
        expect(result.yearsToFire).toBeNull();
        expect(result.atTargetAge.accessible).toBe(0);
        expect(result.atTargetAge.super).toBe(1_010_000);
    });
    it("reports starting attainment, depletion and an unreachable horizon", () => {
        expect(
            projectFire({ ...fire, accessiblePortfolio: 100_000 }).yearsToFire,
        ).toBe(0);
        const result = projectFire({
            ...fire,
            accessiblePortfolio: 1000,
            annualSaving: -600,
        });
        expect(result).toMatchObject({
            depletedAfterYears: 2,
            yearsToFire: null,
        });
        expect(result.trajectory[2].accessible).toBe(0);
        expect(() => projectFire({ ...fire, withdrawalRate: 0 })).toThrow();
        expect(() => projectFire({ ...fire, targetAge: 20 })).toThrow();
    });
});

const buy: FifoTrade = {
    id: "b1",
    holdingId: "h1",
    currency: "AUD",
    side: "buy",
    units: 0.5,
    price: 100,
    fees: 5,
    date: "2024-02-02",
};
const sell: FifoTrade = {
    ...buy,
    id: "s1",
    side: "sell",
    units: 0.75,
    price: 200,
    fees: 3,
    date: "2025-02-03",
};
describe("FIFO lot accounting", () => {
    it("preserves a fractional residual after matching a very large disposal", () => {
        const acquisitions: FifoTrade[] = [
            {
                ...buy,
                id: "small",
                units: 1e-8,
                price: 1,
                fees: 0,
                date: "2024-01-01",
            },
            {
                ...buy,
                id: "large",
                units: 1e12,
                price: 1e-6,
                fees: 0,
                date: "2024-01-02",
            },
        ];
        const disposal: FifoTrade = {
            ...sell,
            id: "largeSale",
            units: 1e12,
            price: 1e-6,
            fees: 0,
            date: "2024-01-03",
        };
        expect(
            calculateFifo([...acquisitions, disposal], {
                historyComplete: true,
            }).remaining[0].units,
        ).toBe(1e-8);
        const result = calculateFifo(
            [
                ...acquisitions,
                disposal,
                {
                    ...disposal,
                    id: "residualSale",
                    units: 1e-8,
                    date: "2024-01-04",
                },
            ],
            { historyComplete: true },
        );
        expect(result.remaining[0].units).toBe(0);
        expect(result.sales[1].lots[0].acquisitionId).toBe("large");
        expect(result.sales[1].lots[0].units).toBe(1e-8);
    });
    it("limits oversell tolerance to the submitted sale even at tiny scales", () => {
        expect(() =>
            calculateFifo(
                [
                    { ...buy, units: 1e-8, fees: 0 },
                    { ...sell, units: 1.00000001e-8, fees: 0 },
                ],
                { historyComplete: true },
            ),
        ).toThrow(/more units/);
        const result = calculateFifo(
            [
                { ...buy, units: 0.3, fees: 0 },
                { ...sell, units: 0.1 + 0.2, fees: 0 },
            ],
            { historyComplete: true },
        );
        expect(result.remaining[0].units).toBe(0);
        expect(result.sales[0].lots[0].netProceeds).toBe(
            result.sales[0].netProceeds,
        );
    });
    it("matches a small sale across lots even when later inventory is enormous", () => {
        const result = calculateFifo(
            [
                {
                    ...buy,
                    id: "small",
                    units: 1e-8,
                    price: 1,
                    fees: 0,
                    date: "2024-01-01",
                },
                {
                    ...buy,
                    id: "expensive",
                    units: 0.001,
                    price: 1e6,
                    fees: 0,
                    date: "2024-01-02",
                },
                {
                    ...buy,
                    id: "large",
                    units: 1e12,
                    price: 1e-6,
                    fees: 0,
                    date: "2024-01-03",
                },
                {
                    ...sell,
                    id: "sale",
                    units: 0.001,
                    price: 1e6,
                    fees: 0,
                    date: "2024-01-04",
                },
            ],
            { historyComplete: true },
        );
        const sale = result.sales[0];
        expect(sale.lots).toHaveLength(2);
        expect(sale.lots[1].units).toBeCloseTo(0.00099999, 12);
        expect(sale.costBase).toBeCloseTo(999.99000001, 8);
        expect(sale.netProceeds).toBe(1000);
        expect(sale.gain).toBeCloseTo(0.00999999, 8);
        expect(sale.lots.reduce((sum, lot) => sum + lot.units, 0)).toBeCloseTo(
            0.001,
            12,
        );
        expect(sale.lots.reduce((sum, lot) => sum + lot.gain, 0)).toBeCloseTo(
            sale.gain,
            8,
        );
        expect(
            result.summary[0].capitalGains - result.summary[0].capitalLosses,
        ).toBeCloseTo(result.summary[0].realisedGain, 8);
    });
    it("allocates fractional acquisition and disposal brokerage across lots", () => {
        const result = calculateFifo(
            [
                sell,
                buy,
                {
                    ...buy,
                    id: "b2",
                    units: 1,
                    price: 120,
                    fees: 10,
                    date: "2025-01-01",
                },
            ],
            { historyComplete: true },
        );
        expect(result.sales[0]).toMatchObject({
            netProceeds: 147,
            costBase: 87.5,
            gain: 59.5,
        });
        expect(result.sales[0].lots[0]).toMatchObject({
            units: 0.5,
            costBase: 55,
            netProceeds: 98,
            gain: 43,
            heldOverTwelveMonths: true,
        });
        expect(result.sales[0].lots[1]).toMatchObject({
            units: 0.25,
            costBase: 32.5,
            netProceeds: 49,
            gain: 16.5,
            heldOverTwelveMonths: false,
        });
        expect(result.remaining[0]).toMatchObject({
            units: 0.75,
            costBase: 97.5,
        });
        expect(result.summary[0]).toMatchObject({
            realisedGain: 59.5,
            longHeldGains: 43,
        });
    });
    it("rejects overselling, duplicate IDs, incomplete and inconsistent histories", () => {
        expect(() =>
            calculateFifo([buy, sell], { historyComplete: true }),
        ).toThrow(/more units/);
        expect(() => calculateFifo([buy], { historyComplete: false })).toThrow(
            /complete/,
        );
        expect(() =>
            calculateFifo([buy, buy], { historyComplete: true }),
        ).toThrow(/unique/);
        expect(() =>
            calculateFifo([buy, { ...sell, currency: "USD" }], {
                historyComplete: true,
            }),
        ).toThrow(/currency/);
        expect(() =>
            calculateFifo([{ ...buy, units: -1 }], { historyComplete: true }),
        ).toThrow();
    });
    it("separates currency summaries and leaves losses undiscounted", () => {
        const result = calculateFifo(
            [
                buy,
                { ...sell, units: 0.5, price: 50 },
                { ...buy, id: "usdBuy", holdingId: "usd", currency: "USD" },
                {
                    ...sell,
                    id: "usdSell",
                    holdingId: "usd",
                    currency: "USD",
                    units: 0.5,
                },
            ],
            { historyComplete: true },
        );
        expect(result.summary).toHaveLength(2);
        expect(result.summary[0]).toMatchObject({
            realisedGain: -33,
            capitalLosses: 33,
            longHeldGains: 0,
        });
    });
    it("handles decimal rounding without permitting a material oversell", () => {
        const result = calculateFifo(
            [
                { ...buy, units: 0.1 },
                { ...buy, id: "b2", units: 0.2 },
                { ...sell, units: 0.3 },
            ],
            { historyComplete: true },
        );
        expect(result.remaining[0].units).toBeCloseTo(0, 12);
        expect(() =>
            calculateFifo(
                [
                    { ...buy, units: 1 },
                    { ...sell, units: 1.00000001 },
                ],
                { historyComplete: true },
            ),
        ).toThrow();
    });
    it("preserves explicitly entered same-day sequence", () => {
        expect(
            calculateFifo([buy, { ...sell, date: buy.date, units: 0.5 }], {
                historyComplete: true,
            }).sales[0].lots[0].heldOverTwelveMonths,
        ).toBe(false);
        expect(() =>
            calculateFifo([{ ...sell, date: buy.date, units: 0.5 }, buy], {
                historyComplete: true,
            }),
        ).toThrow();
    });
});
