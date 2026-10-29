import { describe, expect, it } from "vitest";

import {
    estimateFamilyBenefits,
    type FamilyBenefitChild,
    type FamilyBenefitsInput,
    familyBenefitShare,
} from "./family-benefits";

const child = (
    overrides: Partial<FamilyBenefitChild> = {},
): FamilyBenefitChild => ({
    id: "child-1",
    age: 4,
    carePercent: 100,
    ...overrides,
});
const scenario = (
    overrides: Partial<FamilyBenefitsInput> = {},
): FamilyBenefitsInput => ({
    year: "2026-27",
    adjustedTaxableIncome: 0,
    spouseAdjustedTaxableIncome: 0,
    partnered: false,
    residencyEligible: true,
    supplementsEligible: true,
    children: [child()],
    ...overrides,
});

describe("Family Tax Benefit rates and income tests", () => {
    it.each([
        ["2025-26", 5927.6, 5040.65, 938.05, 459.9, 12366.2],
        ["2026-27", 6139.3, 5223.15, 970.9, 478.15, 12811.5],
    ] as const)(
        "uses the published annual rates for %s",
        (year, annualA, annualB, supplementA, supplementB, total) => {
            expect(estimateFamilyBenefits(scenario({ year }))).toMatchObject({
                annualA,
                annualB,
                supplementA,
                supplementB,
                total,
            });
        },
    );

    it.each([
        ["2025-26", 66722, 118771, 7712.45, 1901.65],
        ["2026-27", 69131, 123078, 7989.85, 1971],
    ] as const)(
        "applies both income thresholds in %s",
        (year, lower, higher, maximum, base) => {
            const input = scenario({ year, children: [child({ age: 13 })] });
            expect(
                estimateFamilyBenefits({
                    ...input,
                    adjustedTaxableIncome: lower,
                }).annualA,
            ).toBe(maximum);
            expect(
                estimateFamilyBenefits({
                    ...input,
                    adjustedTaxableIncome: lower + 100,
                }).annualA,
            ).toBeCloseTo(maximum - 20, 2);
            expect(
                estimateFamilyBenefits({
                    ...input,
                    adjustedTaxableIncome: higher,
                }).annualA,
            ).toBe(base);
            expect(
                estimateFamilyBenefits({
                    ...input,
                    adjustedTaxableIncome: higher + 100,
                }).annualA,
            ).toBeCloseTo(base - 30, 2);
            expect(
                estimateFamilyBenefits({
                    ...input,
                    adjustedTaxableIncome: 1_000_000,
                }).annualA,
            ).toBe(0);
        },
    );

    it("keeps the higher comparative Method 1 entitlement for a larger family above the higher threshold", () => {
        const result = estimateFamilyBenefits(
            scenario({
                adjustedTaxableIncome: 124078,
                children: [
                    child({ age: 14 }),
                    child({ id: "child-2", age: 15 }),
                ],
            }),
        );
        // 2 × 7,989.85 − 20% × (123,078 − 69,131) − 30% × 1,000.
        expect(result.annualA).toBe(4890.3);
        expect(result.supplementA).toBe(0);
    });

    it("uses combined partner ATI for A, and identifies the higher and lower earners for B", () => {
        const first = scenario({
            partnered: true,
            adjustedTaxableIncome: 65000,
            spouseAdjustedTaxableIncome: 20000,
        });
        const second = {
            ...first,
            adjustedTaxableIncome: 20000,
            spouseAdjustedTaxableIncome: 65000,
        };
        expect(estimateFamilyBenefits(first)).toEqual(
            estimateFamilyBenefits(second),
        );
        expect(estimateFamilyBenefits(first)).toMatchObject({
            familyAdjustedTaxableIncome: 85000,
            annualA: 2965.5,
            annualB: 2653.95,
            supplementA: 0,
        });
        expect(
            estimateFamilyBenefits({ ...first, partnered: false })
                .familyAdjustedTaxableIncome,
        ).toBe(65000);
    });

    it("limits the A supplement at $80,000 inclusive, even with income support", () => {
        expect(
            estimateFamilyBenefits(scenario({ adjustedTaxableIncome: 80000 }))
                .supplementA,
        ).toBe(970.9);
        const result = estimateFamilyBenefits(
            scenario({
                adjustedTaxableIncome: 80000.01,
                incomeSupportExemptA: true,
            }),
        );
        expect(result).toMatchObject({ annualA: 6139.3, supplementA: 0 });
    });

    it.each([
        ["2025-26", 120007, 6935, 5040.65, 459.9],
        ["2026-27", 124327, 7154, 5223.15, 478.15],
    ] as const)(
        "enforces B primary and secondary thresholds in %s",
        (year, primary, secondary, maximum, supplement) => {
            const input = scenario({
                year,
                partnered: true,
                adjustedTaxableIncome: primary,
                spouseAdjustedTaxableIncome: secondary,
            });
            expect(estimateFamilyBenefits(input).annualB).toBe(maximum);
            expect(
                estimateFamilyBenefits({
                    ...input,
                    adjustedTaxableIncome: primary + 0.01,
                }),
            ).toMatchObject({ annualB: 0, supplementB: 0 });
            expect(
                estimateFamilyBenefits({
                    ...input,
                    spouseAdjustedTaxableIncome: secondary + 100,
                }).annualB,
            ).toBeCloseTo(maximum - 20, 2);
            // The supplement is part of the income-tested annual maximum, not an unconditional add-on.
            expect(
                estimateFamilyBenefits({
                    ...input,
                    spouseAdjustedTaxableIncome:
                        secondary + (maximum + 100) / 0.2,
                }),
            ).toMatchObject({
                annualB: 0,
                supplementB: Number((supplement - 100).toFixed(2)),
            });
            expect(
                estimateFamilyBenefits({
                    ...input,
                    spouseAdjustedTaxableIncome:
                        secondary + (maximum + supplement) / 0.2,
                }),
            ).toMatchObject({ annualB: 0, supplementB: 0 });
        },
    );

    it("exempts only the B primary test while qualifying income support is received", () => {
        const result = estimateFamilyBenefits(
            scenario({
                partnered: true,
                adjustedTaxableIncome: 200000,
                spouseAdjustedTaxableIncome: 8154,
                incomeSupportExemptB: true,
            }),
        );
        expect(result.annualB).toBe(5023.15);
    });
});

describe("FTB shared care and eligibility", () => {
    it.each([
        [0, 0],
        [34, 0],
        [35, 25],
        [40, 35],
        [47, 49],
        [48, 50],
        [50, 50],
        [52, 50],
        [53, 51],
        [60, 65],
        [65, 75],
        [66, 100],
        [100, 100],
    ])("maps %i%% assessed care to %i%% FTB", (care, share) => {
        expect(familyBenefitShare(care)).toBe(share);
    });

    it("applies the statutory share to standard amounts and annual supplements", () => {
        const result = estimateFamilyBenefits(
            scenario({ children: [child({ carePercent: 35 })] }),
        );
        expect(result).toMatchObject({
            annualA: 1534.83,
            annualB: 1305.79,
            supplementA: 242.73,
            supplementB: 119.54,
        });
    });

    it("chooses the highest shared-care B rate and highest supplement share independently", () => {
        const result = estimateFamilyBenefits(
            scenario({
                children: [
                    child({ carePercent: 60 }),
                    child({ id: "older", age: 8, carePercent: 66 }),
                ],
            }),
        );
        expect(result.annualB).toBe(3646.35);
        expect(result.supplementB).toBe(478.15);
    });

    it("applies the couple's youngest-child gate before choosing the B standard rate", () => {
        const older = child({ id: "older", age: 14 });
        expect(
            estimateFamilyBenefits(
                scenario({ partnered: true, children: [older] }),
            ).annualB,
        ).toBe(0);
        expect(
            estimateFamilyBenefits(
                scenario({
                    partnered: true,
                    grandparentCarer: true,
                    children: [older],
                }),
            ).annualB,
        ).toBe(3646.35);
        expect(
            estimateFamilyBenefits(
                scenario({
                    partnered: true,
                    children: [child({ carePercent: 35 }), older],
                }),
            ).annualB,
        ).toBe(3646.35);
    });

    it("requires senior secondary eligibility and checks the different A and B birthday limits", () => {
        expect(
            estimateFamilyBenefits(scenario({ children: [child({ age: 16 })] }))
                .total,
        ).toBe(0);
        expect(
            estimateFamilyBenefits(
                scenario({
                    children: [child({ age: 16, secondaryStudent: true })],
                }),
            ).annualA,
        ).toBe(7989.85);
        const age18 = child({ age: 18, secondaryStudent: true });
        expect(
            estimateFamilyBenefits(scenario({ children: [age18] })),
        ).toMatchObject({ annualA: 7989.85, annualB: 0 });
        expect(
            estimateFamilyBenefits(
                scenario({
                    children: [{ ...age18, age18CalendarYearEligible: true }],
                }),
            ).annualB,
        ).toBe(3646.35);
        const age19 = child({ age: 19, secondaryStudent: true });
        expect(
            estimateFamilyBenefits(scenario({ children: [age19] })).total,
        ).toBe(0);
        expect(
            estimateFamilyBenefits(
                scenario({
                    children: [{ ...age19, age19CalendarYearEligible: true }],
                }),
            ),
        ).toMatchObject({ annualA: 7989.85, annualB: 0 });
        expect(
            estimateFamilyBenefits(
                scenario({
                    children: [child({ age: 20, secondaryStudent: true })],
                }),
            ).total,
        ).toBe(0);
    });

    it("returns zero without eligible children or residence and excludes a child receiving a disqualifying benefit", () => {
        expect(estimateFamilyBenefits(scenario({ children: [] })).total).toBe(
            0,
        );
        expect(
            estimateFamilyBenefits(scenario({ residencyEligible: false }))
                .total,
        ).toBe(0);
        expect(
            estimateFamilyBenefits(
                scenario({
                    children: [child({ receivesIncomeSupport: true })],
                }),
            ).total,
        ).toBe(0);
        expect(
            estimateFamilyBenefits(
                scenario({ children: [child({ carePercent: 34 })] }),
            ).total,
        ).toBe(0);
    });

    it("excludes Part B on parental leave pay days without reducing Part A", () => {
        const result = estimateFamilyBenefits(
            scenario({ paidParentalLeaveDays: 100 }),
        );
        expect(result.annualA).toBe(6139.3);
        expect(result.annualB).toBe(3792.15);
        expect(result.supplementB).toBe(347.15);
        expect(
            estimateFamilyBenefits(scenario({ paidParentalLeaveDays: 365 })),
        ).toMatchObject({ annualB: 0, supplementB: 0 });
    });

    it("keeps annual supplements out of regular payments when reconciliation is not assumed", () => {
        expect(
            estimateFamilyBenefits(scenario({ supplementsEligible: false })),
        ).toMatchObject({
            annualA: 6139.3,
            annualB: 5223.15,
            supplements: 0,
            total: 11362.45,
        });
    });
});

describe("FTB maintenance income", () => {
    const supported = scenario({
        children: [
            child({ maintenanceCaseId: "case", maintenanceAction: "met" }),
        ],
        maintenanceCases: [
            { id: "case", recipient: "self", annualAmount: 2080.5 },
        ],
    });

    it("applies the 50% taper only above the free area and never below base", () => {
        expect(estimateFamilyBenefits(supported)).toMatchObject({
            annualA: 6139.3,
            maintenanceIncomeFreeArea: 2080.5,
            maintenanceReduction: 0,
        });
        expect(
            estimateFamilyBenefits({
                ...supported,
                maintenanceCases: [
                    { id: "case", recipient: "self", annualAmount: 4080.5 },
                ],
            }),
        ).toMatchObject({ annualA: 5139.3, maintenanceReduction: 1000 });
        expect(
            estimateFamilyBenefits({
                ...supported,
                maintenanceCases: [
                    { id: "case", recipient: "self", annualAmount: 100000 },
                ],
            }).annualA,
        ).toBe(1971);
    });

    it("adds the income and maintenance reductions and retains maintenance testing under income support", () => {
        const input = {
            ...supported,
            adjustedTaxableIncome: 70131,
            maintenanceCases: [
                {
                    id: "case",
                    recipient: "self" as const,
                    annualAmount: 4080.5,
                },
            ],
        };
        expect(estimateFamilyBenefits(input).annualA).toBe(4939.3);
        expect(
            estimateFamilyBenefits({ ...input, incomeSupportExemptA: true })
                .annualA,
        ).toBe(5139.3);
        expect(
            estimateFamilyBenefits({ ...input, maintenanceIncomeExempt: true })
                .annualA,
        ).toBe(5939.3);
    });

    it("protects children outside the support case through a per-payer ceiling", () => {
        const result = estimateFamilyBenefits({
            ...supported,
            children: [...supported.children, child({ id: "other", age: 10 })],
            maintenanceCases: [
                { id: "case", recipient: "self", annualAmount: 100000 },
            ],
        });
        expect(result).toMatchObject({
            annualA: 8110.3,
            maintenanceReduction: 4168.3,
        });
    });

    it("combines capped case income before applying the family free area", () => {
        const input = scenario({
            children: [
                child({ maintenanceCaseId: "first" }),
                child({ id: "other", age: 10, maintenanceCaseId: "second" }),
            ],
            maintenanceCases: [
                { id: "first", recipient: "self", annualAmount: 20000 },
                { id: "second", recipient: "self", annualAmount: 100 },
            ],
        });
        expect(estimateFamilyBenefits(input)).toMatchObject({
            maintenanceIncomeFreeArea: 2774,
            maintenanceReduction: 3524.8,
            annualA: 8753.8,
        });
        expect(
            estimateFamilyBenefits({
                ...input,
                children: [...input.children].reverse(),
                maintenanceCases: [...(input.maintenanceCases ?? [])].reverse(),
            }).annualA,
        ).toBe(8753.8);
    });

    it("uses the doubled basic free area only when both partners receive support for eligible children", () => {
        const input = scenario({
            partnered: true,
            children: [
                child({ maintenanceCaseId: "first" }),
                child({ id: "other", age: 10, maintenanceCaseId: "second" }),
            ],
            maintenanceCases: [
                { id: "first", recipient: "self", annualAmount: 3000 },
                { id: "second", recipient: "partner", annualAmount: 3000 },
            ],
        });
        expect(estimateFamilyBenefits(input)).toMatchObject({
            maintenanceIncomeFreeArea: 4854.5,
            maintenanceReduction: 572.75,
            annualA: 11705.85,
        });
        expect(
            estimateFamilyBenefits({
                ...input,
                children: input.children.map((item) => ({
                    ...item,
                    receivesIncomeSupport: item.id === "other",
                })),
            }).maintenanceIncomeFreeArea,
        ).toBe(2080.5);
    });

    it("limits a child failing maintenance action to base and excludes that child's support", () => {
        expect(
            estimateFamilyBenefits({
                ...supported,
                children: [
                    child({
                        maintenanceAction: "not-met",
                        maintenanceCaseId: "case",
                    }),
                ],
            }),
        ).toMatchObject({
            annualA: 1971,
            maintenanceReduction: 0,
            supplementA: 970.9,
        });
        expect(
            estimateFamilyBenefits({
                ...supported,
                children: [
                    child({
                        maintenanceAction: "exempt",
                        maintenanceCaseId: "case",
                    }),
                ],
            }).annualA,
        ).toBe(6139.3);
    });

    it("excludes support allocated to ineligible children, accepting explicit assessed allocations", () => {
        const input = {
            ...supported,
            children: [
                ...supported.children,
                child({ id: "adult", age: 21, maintenanceCaseId: "case" }),
            ],
            maintenanceCases: [
                { id: "case", recipient: "self" as const, annualAmount: 6000 },
            ],
        };
        expect(estimateFamilyBenefits(input)).toMatchObject({
            maintenanceReduction: 459.75,
            annualA: 5679.55,
        });
        expect(
            estimateFamilyBenefits({
                ...input,
                maintenanceCases: [
                    {
                        id: "case",
                        recipient: "self",
                        annualAmount: 6000,
                        childAmounts: { "child-1": 2000, adult: 4000 },
                    },
                ],
            }).maintenanceReduction,
        ).toBe(0);
    });

    it("retains the Method 2 amount above the higher threshold despite large maintenance income", () => {
        const result = estimateFamilyBenefits({
            ...supported,
            adjustedTaxableIncome: 124078,
        });
        expect(result.annualA).toBe(1671);
        expect(result.maintenanceReduction).toBe(0);
    });

    it("reports only the maintenance reduction that remains after the income test and base floor", () => {
        const result = estimateFamilyBenefits({
            ...supported,
            adjustedTaxableIncome: 89000,
            maintenanceCases: [
                { id: "case", recipient: "self", annualAmount: 4080.5 },
            ],
        });
        expect(result).toMatchObject({
            annualA: 1971,
            maintenanceReduction: 194.5,
        });
    });
});

describe("FTB input and reporting boundaries", () => {
    it.each([
        { adjustedTaxableIncome: Number.NaN },
        { spouseAdjustedTaxableIncome: -1 },
        { children: [child({ carePercent: 35.5 })] },
        { children: [child({ age: -1 })] },
        { children: [child(), child()] },
        { paidParentalLeaveDays: 366 },
        { children: [child({ maintenanceCaseId: "missing" })] },
        {
            maintenanceCases: [
                { id: "orphan", recipient: "self" as const, annualAmount: 100 },
            ],
        },
    ])("rejects invalid or inconsistent scenarios: %o", (overrides) => {
        expect(() => estimateFamilyBenefits(scenario(overrides))).toThrow(
            RangeError,
        );
    });

    it("rejects unmatched support allocations and partner support in a single household", () => {
        const input = scenario({
            children: [child({ maintenanceCaseId: "case" })],
            maintenanceCases: [
                {
                    id: "case",
                    recipient: "self",
                    annualAmount: 100,
                    childAmounts: { "child-1": 99 },
                },
            ],
        });
        expect(() => estimateFamilyBenefits(input)).toThrow(
            "equal the case total",
        );
        expect(() =>
            estimateFamilyBenefits({
                ...input,
                maintenanceCases: [
                    { id: "case", recipient: "partner", annualAmount: 100 },
                ],
            }),
        ).toThrow("partnered household");
    });

    it("reports reconciled totals and makes assumptions and exclusions available to the interface", () => {
        const result = estimateFamilyBenefits(
            scenario({ children: [child({ carePercent: 35 })] }),
        );
        expect(result.total).toBeCloseTo(
            result.annualA + result.annualB + result.supplements,
            2,
        );
        expect(result.supplements).toBeCloseTo(
            result.supplementA + result.supplementB,
            2,
        );
        expect(result.assumptions.join(" ")).toContain(
            "adjusted taxable income",
        );
        expect(result.limitations.join(" ")).toContain("Rent Assistance");
        expect(result.limitations.join(" ")).toContain(
            "maintenance arrears credits",
        );
    });
});
