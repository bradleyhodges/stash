import { describe, expect, it } from "vitest";

import {
    estimateFamilyBenefits,
    type FamilyBenefitsInput,
} from "./family-benefits";
import {
    estimateTaxPlanning,
    INITIAL_TAX_PLANNING_INPUT,
} from "./tax-planning";
import { taxReportCsv, taxReportRows, taxReportText } from "./tax-report";

describe("tax reports", () => {
    it("includes assumptions, warnings, version and signed results without private row identifiers", () => {
        const input = {
            ...INITIAL_TAX_PLANNING_INPUT,
            salary: 90_000,
            overtime: [
                {
                    id: "private-row-reference",
                    hours: 2,
                    hourlyRate: 50,
                    weeks: 40,
                    attractsSuper: false,
                },
            ],
        };
        const estimate = estimateTaxPlanning(input);
        if (estimate.status !== "estimated")
            throw new Error("Expected a complete estimate");
        const text = taxReportText(taxReportRows(input, estimate));
        expect(text).toContain(estimate.version);
        expect(text).toContain(
            `Annual cash after tax and contributions: ${estimate.annualTakeHome.toFixed(2)}`,
        );
        expect(text).toContain("Overtime 1: hours: 2");
        expect(text).not.toContain("private-row-reference");
        expect(text).toContain("not payroll withholding");
    });
    it("escapes CSV delimiters and neutralizes formulas while preserving signed numbers", () => {
        expect(
            taxReportCsv([
                ['quoted, "label"', "=1+1"],
                ["Refund", -150.5],
            ]),
        ).toBe(
            'Description,Value\r\n"quoted, ""label""","\'=1+1"\r\n"Refund","-150.50"',
        );
    });
    it("exports family assumptions and separates regular payments from supplements without private identifiers", () => {
        const estimate = estimateTaxPlanning(INITIAL_TAX_PLANNING_INPUT);
        if (estimate.status !== "estimated")
            throw new Error("Expected tax estimate");
        const input: FamilyBenefitsInput = {
            year: "2026-27",
            partnered: false,
            adjustedTaxableIncome: 0,
            spouseAdjustedTaxableIncome: 0,
            residencyEligible: true,
            supplementsEligible: true,
            children: [
                {
                    id: "private-child-id",
                    age: 4,
                    carePercent: 100,
                    maintenanceCaseId: "private-case-id",
                },
            ],
            maintenanceCases: [
                { id: "private-case-id", annualAmount: 0, recipient: "self" },
            ],
        };
        const text = taxReportText(
            taxReportRows(INITIAL_TAX_PLANNING_INPUT, estimate, {
                input,
                estimate: estimateFamilyBenefits(input),
            }),
        );
        expect(text).toContain("FTB child 1 support case: 1");
        expect(text).toContain(
            "FTB Part A annual excluding supplement: 6139.30",
        );
        expect(text).toContain("FTB year-end supplements: 1449.05");
        expect(text).not.toContain("private-child-id");
        expect(text).not.toContain("private-case-id");
    });
});
