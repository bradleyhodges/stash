import { describe, expect, it } from "vitest";

import { helpRepayment, lowIncomeTaxOffset, residentIncomeTax } from "./tax";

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
