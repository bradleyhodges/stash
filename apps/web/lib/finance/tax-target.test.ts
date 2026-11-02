import { describe, expect, it } from "vitest";

import {
    estimateTaxPlanning,
    INITIAL_TAX_PLANNING_INPUT,
    type TaxPlanningInput,
} from "./tax-planning";
import { solveTargetSalary, targetSalaryInput } from "./tax-target";

const initial: TaxPlanningInput = {
    ...INITIAL_TAX_PLANNING_INPUT,
    salary: 100000,
};

function solved(input: TaxPlanningInput, target: number) {
    const result = solveTargetSalary(input, target);
    if (result.status !== "solved") throw new Error(result.reasons.join(" "));
    expect(result.estimate.annualTakeHome).toBeGreaterThanOrEqual(target);
    expect(result.difference).toBeLessThanOrEqual(1);
    expect(
        estimateTaxPlanning(targetSalaryInput(input, result.salary)),
    ).toEqual(result.estimate);

    return result;
}

describe("salary from target annual take-home pay", () => {
    it.each([0, 20000, 60000, 80000, 120000, 250000])(
        "reaches %s with a reproducible cash salary",
        (target) => {
            solved(initial, target);
        },
    );
    it("normalizes only the fields applied by the UI", () => {
        const input = {
            ...initial,
            salary: 70,
            period: "hourly" as const,
            salaryIncludesSuper: true,
            workFraction: 80,
            purchasedLeaveWeeks: 3,
            bonus: 5000,
            allowances: 1200,
            salarySacrifice: 2000,
            leasePreTax: 1000,
            interest: 500,
            workDeductions: 750,
        };
        const before = structuredClone(input);
        const result = solved(input, 80000);
        expect(input).toEqual(before);
        expect(targetSalaryInput(input, result.salary)).toEqual({
            ...before,
            salary: result.salary,
            period: "annual",
            salaryIncludesSuper: false,
            workFraction: 100,
            purchasedLeaveWeeks: 0,
        });
    });
    it("retains HELP, family and Medicare surcharge settings around tax cliffs", () => {
        solved(
            {
                ...initial,
                hasHelp: true,
                helpDebt: 100000,
                hospitalCoverDays: 0,
            },
            78000,
        );
        solved(
            {
                ...initial,
                hasSpouse: true,
                spouseMlsIncome: 180000,
                spouseTaxableIncome: 180000,
                hospitalCoverDays: 0,
            },
            70000,
        );
    });
    it.each([106000, 124000, 165000])(
        "finds a verified solution across the MLS cliff at salary %s",
        (salary) => {
            const before = estimateTaxPlanning({
                ...initial,
                salary,
                hospitalCoverDays: 0,
            });
            const after = estimateTaxPlanning({
                ...initial,
                salary: salary + 1,
                hospitalCoverDays: 0,
            });
            if (before.status !== "estimated" || after.status !== "estimated")
                throw new Error("Invalid fixture");
            expect(after.annualTakeHome).toBeLessThan(before.annualTakeHome);
            const target = (before.annualTakeHome + after.annualTakeHome) / 2;
            solved(
                { ...initial, salary: salary - 5000, hospitalCoverDays: 0 },
                target,
            );
            solved(
                { ...initial, salary: salary + 5000, hospitalCoverDays: 0 },
                target,
            );
        },
    );
    it("can find a supported lower salary with fixed pre-tax deductions", () =>
        solved(
            {
                ...initial,
                salarySacrifice: 10000,
                personalDeductibleSuper: 2000,
            },
            20000,
        ));
    it("reports a super contribution cap instead of silently changing it", () => {
        const result = solveTargetSalary(
            { ...initial, capEmployerSuper: false },
            500000,
        );
        expect(result.status).toBe("unsupported");
        if (result.status === "unsupported")
            expect(result.reasons.join(" ")).toContain("contribution");
    });
    it.each([
        ["2025-26", 101000, 30000],
        ["2025-26", 118000, 30000],
        ["2025-26", 158000, 30000],
        ["2026-27", 106000, 32500],
        ["2026-27", 124000, 32500],
        ["2026-27", 165000, 32500],
    ] as const)(
        "finds a target before the %s surcharge cliff at %s when a contribution cap prevents recovery",
        (year, threshold, cap) => {
            const input = {
                ...initial,
                year,
                salary: threshold - 5000,
                hospitalCoverDays: 0,
                capEmployerSuper: false,
                employerSuperRate: (cap / (threshold + 100)) * 100,
            };
            const beforeCliff = estimateTaxPlanning({
                ...input,
                salary: threshold - 100,
            });
            const afterCliff = estimateTaxPlanning({
                ...input,
                salary: threshold + 100,
            });
            if (beforeCliff.status !== "estimated")
                throw new Error("Invalid fixture");
            if (afterCliff.status !== "estimated")
                throw new Error("Invalid cap fixture");
            expect(afterCliff.annualTakeHome).toBeLessThan(
                beforeCliff.annualTakeHome,
            );
            solved(input, beforeCliff.annualTakeHome);
        },
    );
    it.each([
        {
            salary: 70000,
            threshold: 76315,
            dependentChildren: 3,
            hasHelp: true,
            helpDebt: 100000,
        },
        { salary: 50000, threshold: 54874, seniorStatus: "single" as const },
    ])(
        "checks the end of family HELP exemption and senior offset before a contribution cap: %j",
        ({ threshold, ...patch }) => {
            const input = {
                ...initial,
                ...patch,
                capEmployerSuper: false,
                employerSuperRate: (32500 / (threshold + 25)) * 100,
            };
            const before = estimateTaxPlanning({
                ...input,
                salary: threshold - 1,
            });
            const after = estimateTaxPlanning({
                ...input,
                salary: threshold + 25,
            });
            if (before.status !== "estimated" || after.status !== "estimated")
                throw new Error("Invalid fixture");
            expect(after.annualTakeHome).toBeLessThan(before.annualTakeHome);
            solved(input, before.annualTakeHome);
        },
    );
    it("checks zero salary before trying a salary that would exceed the contribution cap", () => {
        const result = solveTargetSalary(
            {
                ...initial,
                salary: 0,
                bonus: 100000,
                salarySacrifice: 20500,
                capEmployerSuper: false,
            },
            1000,
        );
        expect(result.status).toBe("solved");
        if (result.status === "solved") expect(result.salary).toBe(0);
    });
    it("enforces the salary search limit even when the initial salary is larger", () => {
        const result = solveTargetSalary({ ...initial, salary: 2e9 }, 1e9);
        expect(result.status).toBe("unsupported");
        if (result.status === "unsupported")
            expect(result.reasons.join(" ")).toContain("search limit");
    });
    it("returns zero salary when other retained income already reaches the target", () => {
        const result = solveTargetSalary({ ...initial, interest: 20000 }, 1000);
        expect(result.status).toBe("solved");
        if (result.status === "solved") {
            expect(result.salary).toBe(0);
            expect(result.difference).toBeGreaterThan(0);
        }
    });
    it("preserves an unsupported annual scenario", () =>
        expect(
            solveTargetSalary({ ...initial, salarySacrifice: 1000000 }, 50000)
                .status,
        ).toBe("unsupported"));
    it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])(
        "rejects invalid target %s",
        (target) =>
            expect(() => solveTargetSalary(initial, target)).toThrow(
                RangeError,
            ),
    );
});
