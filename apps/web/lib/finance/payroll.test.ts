import { describe, expect, it } from "vitest";

import {
    estimatePayroll,
    INITIAL_PAYROLL_INPUT,
    type PayrollInput,
} from "./payroll";
import { PAYROLL_FIXTURES } from "./payroll-fixtures";

const base: PayrollInput = {
    ...INITIAL_PAYROLL_INPUT,
    year: "2026-27",
    paymentDate: "2026-07-01",
    grossPay: 1000,
    period: "weekly",
    category: "resident",
};

describe("ATO regular payroll withholding", () => {
    for (const [year, period, grossPay, ...expected] of PAYROLL_FIXTURES) {
        it(`matches every official scale for ${year} ${period} pay ${grossPay}`, () => {
            for (const [index, scale] of [1, 2, 3, 5, 6].entries()) {
                const result = estimatePayroll({
                    ...base,
                    year,
                    paymentDate: `${year.slice(0, 4)}-07-01`,
                    period,
                    grossPay,
                    category: scale === 3 ? "foreign-resident" : "resident",
                    claimTaxFreeThreshold: scale !== 1,
                    medicareExemption:
                        scale === 5 ? "full" : scale === 6 ? "half" : "none",
                });
                expect(result.totalWithheld, `scale ${scale}`).toBe(
                    expected[index],
                );
            }
        });
    }
    it.each([
        [633.06, "weekly", "none", 0, 10],
        [1142.09, "weekly", "half", 3, 11],
        [1319.21, "weekly", "none", 4, 19],
        [2026.77, "fortnightly", "none", 1, 36],
        [3066.33, "monthly", "none", 0, 61],
    ] as const)(
        "matches the ATO Medicare example %s %s",
        (grossPay, period, medicareExemption, dependentChildren, expected) => {
            expect(
                estimatePayroll({
                    ...base,
                    grossPay,
                    period,
                    medicareExemption,
                    dependentChildren,
                    medicareVariationClaimed: true,
                }).medicareAdjustment,
            ).toBe(expected);
        },
    );
    it("applies declared offsets after period conversion", () => {
        expect(
            estimatePayroll({
                ...base,
                grossPay: 1299.3,
                period: "fortnightly",
                medicareExemption: "full",
                declaredAnnualTaxOffset: 1645,
            }).totalWithheld,
        ).toBe(23);
        expect(
            estimatePayroll({
                ...base,
                grossPay: 5400.33,
                period: "monthly",
                declaredAnnualTaxOffset: 1365,
            }).totalWithheld,
        ).toBe(827);
    });
    it.each([
        [2608.36, "weekly", true, 193],
        [4409.75, "fortnightly", true, 260],
        [10627.88, "monthly", false, 979],
    ] as const)(
        "matches the ATO study-loan example %s %s",
        (grossPay, period, claimTaxFreeThreshold, expected) => {
            expect(
                estimatePayroll({
                    ...base,
                    grossPay,
                    period,
                    claimTaxFreeThreshold,
                    hasStudyLoan: true,
                }).studyLoanWithheld,
            ).toBe(expected);
        },
    );
    it("switches study-loan withholding on the actual 2025 commencement date", () => {
        const input = {
            ...base,
            year: "2025-26" as const,
            grossPay: 1200,
            hasStudyLoan: true,
        };
        expect(
            estimatePayroll({ ...input, paymentDate: "2025-09-23" })
                .studyLoanWithheld,
        ).toBe(12);
        expect(
            estimatePayroll({ ...input, paymentDate: "2025-09-24" })
                .studyLoanWithheld,
        ).toBe(0);
        expect(
            estimatePayroll({
                ...input,
                claimTaxFreeThreshold: false,
                paymentDate: "2025-09-23",
            }).studyLoanWithheld,
        ).toBe(42);
    });
    it.each([
        ["2025-26", [5, 11, 26]],
        ["2026-27", [2, 6, 21]],
    ] as const)("matches schedule 9 examples for %s", (year, expected) => {
        for (const [index, seniorStatus] of (
            ["single", "illness-separated", "couple"] as const
        ).entries()) {
            expect(
                estimatePayroll({
                    ...base,
                    year,
                    paymentDate: `${year.slice(0, 4)}-07-01`,
                    grossPay: 662.95,
                    seniorStatus,
                }).totalWithheld,
            ).toBe(expected[index]);
        }
    });
    it("uses registered working-holiday employer cumulative pay before this payment", () => {
        const input = {
            ...base,
            category: "working-holiday" as const,
            grossPay: 2825.75,
            whmPriorYearToDatePay: 44000,
        };
        expect(estimatePayroll(input).totalWithheld).toBe(424);
        expect(
            estimatePayroll({
                ...input,
                grossPay: 8173.2,
                whmPriorYearToDatePay: 47000,
            }).totalWithheld,
        ).toBe(2452);
        expect(
            estimatePayroll({ ...input, whmPriorYearToDatePay: 45000 })
                .totalWithheld,
        ).toBe(424);
        expect(
            estimatePayroll({ ...input, whmPriorYearToDatePay: 45001 })
                .totalWithheld,
        ).toBe(848);
        expect(
            estimatePayroll({ ...input, whmPriorYearToDatePay: 190001 })
                .totalWithheld,
        ).toBe(1271);
    });
    it("uses foreign-resident withholding for unregistered working-holiday employers", () => {
        expect(
            estimatePayroll({
                ...base,
                category: "working-holiday",
                whmRegisteredEmployer: false,
                hasStudyLoan: true,
            }).totalWithheld,
        ).toBe(
            estimatePayroll({ ...base, category: "foreign-resident" })
                .totalWithheld,
        );
    });
    it("uses no-TFN rates with no offsets or study-loan component", () => {
        expect(
            estimatePayroll({
                ...base,
                grossPay: 1001.99,
                hasTaxFileNumber: false,
                declaredAnnualTaxOffset: 100000,
                hasStudyLoan: true,
            }).totalWithheld,
        ).toBe(470);
        expect(
            estimatePayroll({
                ...base,
                grossPay: 1001.99,
                category: "foreign-resident",
                hasTaxFileNumber: false,
            }).totalWithheld,
        ).toBe(450);
    });
    it("does not apply undeclared family adjustments or offsets without the threshold", () => {
        expect(
            estimatePayroll({ ...base, grossPay: 633, dependentChildren: 5 })
                .medicareAdjustment,
        ).toBe(0);
        const result = estimatePayroll({
            ...base,
            grossPay: 2000,
            claimTaxFreeThreshold: false,
            declaredAnnualTaxOffset: 5000,
            medicareVariationClaimed: true,
            dependentChildren: 5,
        });
        expect(result.taxOffset).toBe(0);
        expect(result.medicareAdjustment).toBe(0);
    });
    it("honours an explicitly declared low-family-income study-loan exemption", () => {
        expect(
            estimatePayroll({
                ...base,
                grossPay: 2000,
                hasStudyLoan: true,
                studyLoanFamilyExemption: true,
            }).studyLoanWithheld,
        ).toBe(0);
    });
    it("does not extend the family Medicare study-loan exemption to foreign residents", () => {
        expect(
            estimatePayroll({
                ...base,
                grossPay: 2000,
                category: "foreign-resident",
                hasStudyLoan: true,
                studyLoanFamilyExemption: true,
            }).studyLoanWithheld,
        ).toBeGreaterThan(0);
    });
    it("converts quarterly withholding and keeps additional withholding separate", () => {
        const weekly = estimatePayroll({
            ...base,
            grossPay: 2000,
            hasStudyLoan: true,
        });
        const quarterly = estimatePayroll({
            ...base,
            grossPay: 26000,
            period: "quarterly",
            hasStudyLoan: true,
            extraWithholding: 50,
        });
        expect(quarterly.totalWithheld).toBe(weekly.totalWithheld * 13 + 50);
        expect(quarterly.netPay).toBe(26000 - quarterly.totalWithheld);
    });
    it.each([
        { paymentDate: "2026-02-30" },
        { paymentDate: "2027-07-01" },
        { paymentDate: "" },
        { grossPay: Number.NaN },
        { extraWithholding: 1001 },
        { dependentChildren: 1.5, medicareVariationClaimed: true },
    ])("rejects invalid payroll input %j", (patch) =>
        expect(() => estimatePayroll({ ...base, ...patch })).toThrow(
            RangeError,
        ),
    );
    it.each([
        { declaredAnnualTaxOffset: Number.NaN, claimTaxFreeThreshold: false },
        { declaredAnnualTaxOffset: Number.NaN, hasTaxFileNumber: false },
        { dependentChildren: Number.NaN, medicareVariationClaimed: false },
        { whmPriorYearToDatePay: Number.NaN },
    ])(
        "ignores an unfinished declaration after its control is switched off %j",
        (patch) => {
            expect(() => estimatePayroll({ ...base, ...patch })).not.toThrow();
        },
    );
    it("handles a zero payment without negative withholding", () =>
        expect(estimatePayroll({ ...base, grossPay: 0 }).totalWithheld).toBe(
            0,
        ));
});
