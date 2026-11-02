import { describe, expect, it } from "vitest";

import {
    estimatePayroll,
    INITIAL_PAYROLL_INPUT,
    type PayrollInput,
} from "./payroll";
import { projectPayrollYear, remainingPayDates } from "./payroll-projection";

const payroll: PayrollInput = {
    ...INITIAL_PAYROLL_INPUT,
    year: "2026-27",
    paymentDate: "2026-07-01",
    category: "resident",
    grossPay: 2000,
    period: "weekly",
};
const input = {
    payroll,
    asOfDate: "2026-12-31",
    nextPayDate: "2027-01-07",
    actualGross: 52000,
    actualWithheld: 13000,
    actualPostTaxDeductions: 500,
    futurePostTaxDeduction: 20,
};

describe("date-based payroll projection", () => {
    it("uses actual totals without fabricating past payments", () => {
        const result = projectPayrollYear(input);
        expect(result.remainingPays).toBe(25);
        expect(result.payDates[0]).toBe("2027-01-07");
        expect(result.payDates.at(-1)).toBe("2027-06-24");
        expect(result.projectedGross).toBe(102000);
        expect(result.projectedPostTaxDeductions).toBe(1000);
        expect(result.projectedWithheld).toBe(13000 + result.futureWithheld);
        expect(result.projectedNet).toBe(
            102000 - result.projectedWithheld - 1000,
        );
        expect(
            projectPayrollYear({ ...input, actualWithheld: 14000 })
                .projectedNet,
        ).toBe(result.projectedNet - 1000);
    });
    it("anchors monthly dates to the original day without February drift", () => {
        expect(
            remainingPayDates(
                "2027-01-01",
                "2027-01-31",
                "2027-06-30",
                "monthly",
            ),
        ).toEqual([
            "2027-01-31",
            "2027-02-28",
            "2027-03-31",
            "2027-04-30",
            "2027-05-31",
            "2027-06-30",
        ]);
        expect(
            remainingPayDates(
                "2027-01-01",
                "2027-01-31",
                "2027-06-30",
                "quarterly",
            ),
        ).toEqual(["2027-01-31", "2027-04-30"]);
    });
    it("handles leap years and includes June 30 pay", () => {
        expect(
            remainingPayDates(
                "2028-01-01",
                "2028-01-31",
                "2028-03-31",
                "monthly",
            ),
        ).toEqual(["2028-01-31", "2028-02-29", "2028-03-31"]);
        expect(
            remainingPayDates(
                "2027-06-01",
                "2027-06-02",
                "2027-06-30",
                "fortnightly",
            ),
        ).toEqual(["2027-06-02", "2027-06-16", "2027-06-30"]);
    });
    it.each([
        ["weekly", "2026-07-08", 52],
        ["fortnightly", "2026-07-15", 26],
    ] as const)(
        "counts the extra %s pay in a year with a July 1 actual and June 30 payday",
        (period, nextPayDate, remainingPays) => {
            const result = projectPayrollYear({
                ...input,
                payroll: { ...payroll, period },
                asOfDate: "2026-07-01",
                nextPayDate,
                actualGross: payroll.grossPay,
                actualWithheld: 0,
                actualPostTaxDeductions: 0,
            });
            expect(result.remainingPays).toBe(remainingPays);
            expect(result.payDates.at(-1)).toBe("2027-06-30");
            expect(result.projectedGross).toBe(
                (remainingPays + 1) * payroll.grossPay,
            );
        },
    );
    it("allows no remaining pay and does not rewrite year-end actuals", () => {
        const result = projectPayrollYear({
            ...input,
            asOfDate: "2027-06-30",
            nextPayDate: "2027-07-01",
        });
        expect(result.remainingPays).toBe(0);
        expect(result.futureWithheld).toBe(0);
        expect(result.projectedGross).toBe(52000);
        expect(result.projectedWithheld).toBe(13000);
        expect(result.projectedNet).toBe(38500);
    });
    it("applies the 2025 study-loan change on each future payment date", () => {
        const result = projectPayrollYear({
            ...input,
            payroll: {
                ...payroll,
                year: "2025-26",
                grossPay: 1200,
                hasStudyLoan: true,
            },
            asOfDate: "2025-09-22",
            nextPayDate: "2025-09-23",
            actualGross: 0,
            actualWithheld: 0,
            actualPostTaxDeductions: 0,
            futurePostTaxDeduction: 0,
        });
        const withoutLoan = projectPayrollYear({
            ...input,
            payroll: { ...payroll, year: "2025-26", grossPay: 1200 },
            asOfDate: "2025-09-22",
            nextPayDate: "2025-09-23",
            actualGross: 0,
            actualWithheld: 0,
            actualPostTaxDeductions: 0,
            futurePostTaxDeduction: 0,
        });
        expect(result.futureWithheld - withoutLoan.futureWithheld).toBe(12);
    });
    it("validates future deductions against future pay rules at the September changeover", () => {
        const futurePayroll: PayrollInput = {
            ...payroll,
            year: "2025-26",
            grossPay: 1200,
            hasStudyLoan: true,
            paymentDate: "2025-09-24",
        };
        const futurePostTaxDeduction = estimatePayroll(futurePayroll).netPay;
        expect(() =>
            projectPayrollYear({
                ...input,
                payroll: futurePayroll,
                asOfDate: "2025-09-23",
                nextPayDate: "2025-09-24",
                futurePostTaxDeduction,
            }),
        ).not.toThrow();
    });
    it("does not apply future deductions when the financial year is complete", () => {
        expect(
            projectPayrollYear({
                ...input,
                asOfDate: "2027-06-30",
                nextPayDate: "2027-07-01",
                futurePostTaxDeduction: 10000,
            }).projectedNet,
        ).toBe(38500);
    });
    it("advances working holiday cumulative pay from actual employer YTD pay", () => {
        const result = projectPayrollYear({
            ...input,
            payroll: {
                ...payroll,
                category: "working-holiday",
                grossPay: 2000,
            },
            asOfDate: "2027-06-15",
            nextPayDate: "2027-06-16",
            actualGross: 44000,
            actualWithheld: 6600,
            actualPostTaxDeductions: 0,
            futurePostTaxDeduction: 0,
        });
        expect(result.remainingPays).toBe(3);
        expect(result.futureWithheld).toBe(300 + 600 + 600);
    });
    it.each([
        { asOfDate: "2026-06-30" },
        { nextPayDate: "2026-12-31" },
        { nextPayDate: "2027-02-30" },
        { actualGross: Number.NaN },
        { actualWithheld: 53000 },
        { futurePostTaxDeduction: 2001 },
    ])("rejects invalid actuals or dates %j", (patch) =>
        expect(() => projectPayrollYear({ ...input, ...patch })).toThrow(
            RangeError,
        ),
    );
});
