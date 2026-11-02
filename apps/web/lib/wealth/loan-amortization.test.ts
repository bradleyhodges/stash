import { describe, expect, it } from "vitest";

import { simulateLoan } from "./loan-amortization";

const input = {
    asOf: "2026-01-01",
    balance: 1000,
    annualRate: 0,
    payment: 100,
    frequency: "month" as const,
};

describe("dated loan amortization", () => {
    it("supports repayments every two calendar months", () => {
        const result = simulateLoan({
            ...input,
            balance: 300,
            frequency: "two-months",
            asOf: "2026-08-31",
        });
        expect(result.payoffDate).toBe("2027-02-28");
        expect(result.totalPayments).toBe(300);
    });
    it("preserves the opening balance and caps the final instalment", () => {
        const result = simulateLoan({ ...input, balance: 1050 });
        expect(result.points[0]).toEqual({
            date: "2026-01-01",
            balance: 1050,
            interestRate: 0,
        });
        expect(result.payoffDate).toBe("2026-12-01");
        expect(result.points.at(-1)?.balance).toBe(0);
        expect(result.totalPayments).toBe(1050);
        expect(result.totalInterest).toBe(0);
        expect(result.status).toBe("projected");
        expect(result.assumedPaymentDate).toBe(true);
    });

    it.each([
        ["2026-01-01", "2026-02-01", 310],
        ["2026-02-01", "2026-03-01", 280],
        ["2024-02-01", "2024-03-01", 290],
    ])("uses actual/365 over %s to %s", (asOf, nextPaymentDate, interest) => {
        const result = simulateLoan({
            ...input,
            asOf,
            nextPaymentDate,
            balance: 36500,
            annualRate: 10,
            payment: 40000,
        });
        expect(result.totalInterest).toBe(interest);
        expect(result.totalPayments).toBe(36500 + interest);
        expect(result.assumedPaymentDate).toBe(false);
    });

    it.each([
        ["week", 70, "2026-02-05"],
        ["fortnight", 140, "2026-02-12"],
        ["month", 300, "2026-02-01"],
    ] as const)(
        "keeps the actual %s payment cadence",
        (frequency, payment, payoffDate) => {
            const result = simulateLoan({
                ...input,
                balance: 300,
                frequency,
                payment,
            });
            expect(result.payoffDate).toBe(payoffDate);
            expect(result.totalPayments).toBe(300);
            expect(result.points.map((point) => point.date)).toEqual(
                payoffDate === "2026-02-01"
                    ? ["2026-01-01", "2026-02-01"]
                    : ["2026-01-01", "2026-02-01", payoffDate],
            );
        },
    );

    it.each([
        ["month", "2026-04-30"],
        ["quarter", "2026-10-31"],
        ["year", "2029-01-31"],
    ] as const)(
        "preserves the month-end anchor for %s payments",
        (frequency, payoffDate) => {
            const result = simulateLoan({
                ...input,
                asOf: "2026-01-31",
                balance: 300,
                frequency,
            });
            expect(result.payoffDate).toBe(payoffDate);
            expect(result.points[1].date).toBe("2026-02-28");
            expect(result.points[2].date).toBe("2026-03-31");
        },
    );

    it("posts monthly interest before a later quarterly payment", () => {
        const result = simulateLoan({
            ...input,
            balance: 36500,
            annualRate: 10,
            frequency: "quarter",
            payment: 40000,
        });
        const februaryInterest =
            Math.round(((36810 * 0.1 * 28) / 365) * 100) / 100;
        const marchOpening = 36810 + februaryInterest;
        const marchInterest =
            Math.round(((marchOpening * 0.1 * 31) / 365) * 100) / 100;
        expect(result.points[1].balance).toBe(36810);
        expect(result.points[2].balance).toBe(marchOpening);
        expect(result.totalInterest).toBeCloseTo(
            310 + februaryInterest + marchInterest,
            2,
        );
    });

    it("settles accrued interest before reducing principal between postings", () => {
        const result = simulateLoan({
            ...input,
            balance: 36500,
            annualRate: 10,
            payment: 1000,
            frequency: "week",
        });
        // Four seven-day accruals and repayments, followed by three days.
        let principal = 36500;
        let pending = 0;
        for (let week = 0; week < 4; week++) {
            pending += (principal * 0.1 * 7) / 365;
            const paidInterest = Math.round(pending * 100) / 100;
            pending -= paidInterest;
            principal -= 1000 - paidInterest;
        }
        pending += (principal * 0.1 * 3) / 365;
        const expected =
            Math.round((principal + Math.round(pending * 100) / 100) * 100) /
            100;
        expect(result.points[1].balance).toBe(expected);
        expect(result.totalInterest).toBeGreaterThan(0);
        expect(result.totalPayments).toBeCloseTo(
            36500 + Number(result.totalInterest),
            2,
        );
    });

    it("counts monthly Budget acceleration once alongside weekly payments", () => {
        const result = simulateLoan({
            ...input,
            balance: 1000,
            payment: 100,
            frequency: "week",
            extraMonthlyPayment: 100,
        });
        expect(result.points[1]).toMatchObject({
            date: "2026-02-01",
            balance: 500,
        });
        expect(result.payoffDate).toBe("2026-03-01");
        expect(result.totalPayments).toBe(1000);
    });

    it("supports repayment funded entirely by monthly Budget acceleration", () => {
        const result = simulateLoan({
            ...input,
            payment: 0,
            extraMonthlyPayment: 500,
        });
        expect(result.payoffDate).toBe("2026-03-01");
        expect(result.totalPayments).toBe(1000);
    });

    it("models a due-today payment without replacing the opening observation", () => {
        const result = simulateLoan({
            ...input,
            nextPaymentDate: input.asOf,
            payment: 2000,
        });
        expect(result.payoffDate).toBe(input.asOf);
        expect(result.points.map((point) => point.balance)).toEqual([1000, 0]);
        expect(result.totalInterest).toBe(0);
        expect(result.totalPayments).toBe(1000);
        expect(result.assumedPaymentDate).toBe(false);
    });

    it("keeps a supplied future date distinct from the monthly output cadence", () => {
        const result = simulateLoan({
            ...input,
            balance: 300,
            nextPaymentDate: "2026-02-15",
        });
        expect(
            result.points.map(({ date, balance }) => [date, balance]),
        ).toEqual([
            ["2026-01-01", 300],
            ["2026-02-01", 300],
            ["2026-03-01", 200],
            ["2026-04-01", 100],
            ["2026-04-15", 0],
        ]);
        const dueToday = simulateLoan({
            ...input,
            balance: 250,
            nextPaymentDate: input.asOf,
        });
        expect(dueToday.payoffDate).toBe("2026-03-01");
        expect(dueToday.points[1].balance).toBe(50);
    });

    it("preserves the leap-day anchor across annual repayments", () => {
        const result = simulateLoan({
            ...input,
            asOf: "2024-02-29",
            balance: 400,
            frequency: "year",
        });
        expect(result.payoffDate).toBe("2028-02-29");
        expect(result.points[12]).toMatchObject({
            date: "2025-02-28",
            balance: 300,
        });
    });

    it("does not compound daily when no monthly interest posting is due", () => {
        const result = simulateLoan({
            ...input,
            balance: 36500,
            annualRate: 10,
            payment: 40000,
            nextPaymentDate: "2026-01-08",
        });
        expect(result.totalInterest).toBe(70);
        expect(result.totalPayments).toBe(36570);
    });

    it("rolls stale anchors forward without changing their original day", () => {
        const result = simulateLoan({
            ...input,
            asOf: "2026-02-01",
            nextPaymentDate: "1900-01-31",
            balance: 200,
        });
        expect(result.payoffDate).toBe("2026-03-31");
        expect(result.assumedPaymentDate).toBe(true);
        const weekly = simulateLoan({
            ...input,
            asOf: "2026-01-03",
            frequency: "week",
            nextPaymentDate: "2025-12-25",
            balance: 100,
        });
        expect(weekly.payoffDate).toBe("2026-01-08");
    });

    it.each([undefined, null, "invalid", "2026-02-30"])(
        "assumes one period for an unusable anchor %s",
        (nextPaymentDate) => {
            const result = simulateLoan({
                ...input,
                nextPaymentDate,
                balance: 100,
            });
            expect(result.payoffDate).toBe("2026-02-01");
            expect(result.assumedPaymentDate).toBe(true);
        },
    );

    it("ramps the rate continuously over one year and holds it thereafter", () => {
        const result = simulateLoan({
            ...input,
            balance: 36500,
            annualRate: 10,
            rateChange: 2,
            payment: 0,
        });
        // The average rate over 31 days of a linear ramp is its midpoint.
        const interest =
            Math.round(
                ((36500 * ((10 + (2 * 15.5) / 365) / 100) * 31) / 365) * 100,
            ) / 100;
        expect(result.points[1].balance).toBe(36500 + interest);
        expect(result.points[1].interestRate).toBeCloseTo(10 + (2 * 31) / 365);
        expect(result.points[12].interestRate).toBe(12);
        expect(result.points[24].interestRate).toBe(12);
    });

    it("clamps scenario rates at zero and 100 including during the ramp", () => {
        const falling = simulateLoan({
            ...input,
            annualRate: 1,
            rateChange: -100,
            payment: 0,
        });
        // The rate reaches zero after 3.65 days; its triangular area is 1.825 rate-days.
        expect(falling.points[1].balance).toBe(1000.05);
        expect(falling.points[1].interestRate).toBe(0);
        const rising = simulateLoan({
            ...input,
            annualRate: 99,
            rateChange: 100,
            payment: 0,
        });
        expect(rising.points[1].interestRate).toBe(100);
        expect(
            rising.points.every((point) => Number.isFinite(point.balance)),
        ).toBe(true);
        expect(rising.totalPayments).toBeNull();
    });

    it("distinguishes a balance that does not fall from a payoff beyond fifty years", () => {
        const growing = simulateLoan({ ...input, annualRate: 12, payment: 1 });
        expect(growing.status).toBe("not-repaying");
        expect(growing.payoffDate).toBeNull();
        expect(growing.totalPayments).toBeNull();
        expect(growing.totalInterest).toBeNull();
        const slow = simulateLoan({ ...input, payment: 1 });
        expect(slow.status).toBe("beyond-horizon");
        expect(slow.points).toHaveLength(601);
        expect(slow.points.at(-1)).toMatchObject({
            date: "2076-01-01",
            balance: 400,
        });
        expect(slow.totalPayments).toBeNull();
    });

    it("does not reject a quarterly repayment before its first due date", () => {
        const result = simulateLoan({
            ...input,
            annualRate: 12,
            frequency: "quarter",
            payment: 1000,
        });
        expect(result.status).toBe("projected");
        expect(result.payoffDate).toBe("2026-07-01");
    });

    it("returns a paid-off zero balance without inventing future payments", () => {
        const result = simulateLoan({ ...input, balance: 0 });
        expect(result.status).toBe("paid-off");
        expect(result.payoffDate).toBe(input.asOf);
        expect(result.totalPayments).toBe(0);
        expect(result.totalInterest).toBe(0);
        expect(result.points).toHaveLength(1);
    });

    it("stops before numeric overflow without exposing partial totals as a payoff", () => {
        const result = simulateLoan({
            ...input,
            balance: 1e12,
            annualRate: 100,
            payment: 0,
        });
        expect(result.status).toBe("not-repaying");
        expect(result.points.length).toBeLessThanOrEqual(601);
        expect(
            result.points.every(
                (point) =>
                    Number.isFinite(point.balance) &&
                    Number.isSafeInteger(Math.round(point.balance * 100)),
            ),
        ).toBe(true);
        expect(result.totalPayments).toBeNull();
        expect(result.totalInterest).toBeNull();
    });

    it.each([
        { balance: NaN },
        { balance: -1 },
        { balance: 1e12 + 1 },
        { annualRate: Infinity },
        { annualRate: -1 },
        { annualRate: 101 },
        { payment: -1 },
        { payment: Infinity },
        { extraMonthlyPayment: -1 },
        { rateChange: NaN },
        { asOf: "2026-02-30" },
        { asOf: "9950-01-01" },
    ])("rejects invalid calculation input %j", (invalid) => {
        expect(() => simulateLoan({ ...input, ...invalid })).toThrow();
    });

    it("rejects an unknown runtime cadence", () => {
        expect(() =>
            Reflect.apply(simulateLoan, undefined, [
                { ...input, frequency: "daily" },
            ]),
        ).toThrow();
    });
});
