import { describe, expect, it } from "vitest";

import {
    estimateResidentSalary,
    helpRepayment,
    lowIncomeTaxOffset,
    residentIncomeTax,
    type SalaryScenario,
    singleMedicareLevy,
} from "./tax";

describe("versioned resident income tax", () => {
    it.each([
        [0, 0, 0],
        [18_200, 0, 0],
        [18_201, 0.16, 0.15],
        [45_000, 4288, 4020],
        [45_001, 4288.3, 4020.3],
        [135_000, 31288, 31020],
        [135_001, 31288.37, 31020.37],
        [190_000, 51638, 51370],
        [190_001, 51638.45, 51370.45],
    ])("uses each bracket boundary for income %s", (income, prior, current) => {
        expect(residentIncomeTax(income, "2025-26")).toBeCloseTo(prior);
        expect(residentIncomeTax(income, "2026-27")).toBeCloseTo(current);
    });
    it("does not silently accept unsupported years or negative income", () => {
        expect(() => residentIncomeTax(1, "2027-28" as "2026-27")).toThrow();
        expect(() => residentIncomeTax(-1, "2026-27")).toThrow();
    });
});
describe("LITO and Medicare", () => {
    it.each([
        [0, 700],
        [37_500, 700],
        [40_000, 575],
        [45_000, 325],
        [60_000, 100],
        [66_667, 0],
    ])("calculates LITO at %s", (income, expected) => {
        expect(lowIncomeTaxOffset(income)).toBeCloseTo(expected);
    });
    it("implements the enacted single-person phase-in, including the upper limit", () => {
        expect(singleMedicareLevy(28_011, "2025-26")).toBe(0);
        expect(singleMedicareLevy(28_012, "2025-26")).toBeCloseTo(0.1);
        expect(singleMedicareLevy(30_000, "2025-26")).toBeCloseTo(198.9);
        expect(singleMedicareLevy(35_013, "2025-26")).toBeCloseTo(700.2);
        expect(singleMedicareLevy(35_014, "2025-26")).toBeCloseTo(700.28);
        expect(singleMedicareLevy(100_000, "2026-27")).toBe(2000);
    });
});
describe("HELP marginal repayments", () => {
    it.each([
        [67_000, 0],
        [67_001, 0.15],
        [125_000, 8700],
        [125_001, 8700.17],
        [179_285, 17928.45],
        [179_286, 17928.6],
        [200_000, 20000],
    ])("supports the 2025–26 threshold at %s", (income, expected) => {
        expect(helpRepayment(income, "2025-26", 100_000)).toBeCloseTo(expected);
    });
    it("uses the official 2026–27 indexable amounts and caps debt", () => {
        expect(helpRepayment(69_528, "2026-27", 100_000)).toBe(0);
        expect(helpRepayment(69_529, "2026-27", 100_000)).toBeCloseTo(0.15);
        expect(helpRepayment(129_717, "2026-27", 100_000)).toBeCloseTo(9028.35);
        expect(helpRepayment(129_718, "2026-27", 100_000)).toBeCloseTo(9028.52);
        expect(helpRepayment(200_000, "2026-27", 300)).toBe(300);
    });
});

const salary: SalaryScenario = {
    year: "2025-26",
    salary: 100_000,
    bonus: 0,
    salaryIncludesSuper: false,
    bonusIsOrdinaryEarnings: true,
    salarySacrifice: 0,
    hasHelp: false,
    repayableHelpDebt: 0,
    supportedProfileConfirmed: true,
    hospitalCoverFullYear: true,
};
describe("bounded salary estimate", () => {
    it("returns non-negative zero-income tax with non-refundable offsets", () => {
        expect(estimateResidentSalary({ ...salary, salary: 0 })).toMatchObject({
            status: "estimated",
            annualTakeHome: 0,
            litoApplied: 0,
            incomeTax: 0,
        });
        expect(
            estimateResidentSalary({ ...salary, salary: 20_000 }),
        ).toMatchObject({ incomeTax: 0, litoApplied: 288, medicareLevy: 0 });
    });
    it("calculates annual cash, tax and employer super independently", () => {
        expect(estimateResidentSalary(salary)).toMatchObject({
            status: "estimated",
            incomeTax: 20_788,
            medicareLevy: 2000,
            employerSuper: 12_000,
            annualTakeHome: 77_212,
        });
        expect(
            estimateResidentSalary({
                ...salary,
                salary: 112_000,
                salaryIncludesSuper: true,
            }),
        ).toMatchObject({
            cashEarnings: 100_000,
            employerSuper: 12_000,
            annualTakeHome: 77_212,
        });
    });
    it("adds salary sacrifice back to HELP and preserves employer SG", () => {
        expect(
            estimateResidentSalary({
                ...salary,
                salarySacrifice: 10_000,
                hasHelp: true,
                repayableHelpDebt: 100_000,
            }),
        ).toMatchObject({
            taxableIncome: 90_000,
            repaymentIncome: 100_000,
            helpRepayment: 4950,
            employerSuper: 12_000,
        });
    });
    it("treats a cash bonus outside the salary package with explicit OTE", () => {
        expect(
            estimateResidentSalary({ ...salary, bonus: 5000 }),
        ).toMatchObject({ cashEarnings: 105_000, employerSuper: 12_600 });
        expect(
            estimateResidentSalary({
                ...salary,
                bonus: 5000,
                bonusIsOrdinaryEarnings: false,
            }),
        ).toMatchObject({ employerSuper: 12_000 });
    });
    it("returns unsupported instead of an authoritative total outside confirmed scope", () => {
        for (const input of [
            { supportedProfileConfirmed: false },
            { hospitalCoverFullYear: false },
            { salary: 200_001 },
            { salarySacrifice: 100_001 },
            { salarySacrifice: 18_001 },
            { bonus: 40_000 },
        ]) {
            expect(estimateResidentSalary({ ...salary, ...input }).status).toBe(
                "unsupported",
            );
        }
    });
});
