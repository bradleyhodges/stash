import { describe, expect, it } from "vitest";

import {
    annualiseIncome,
    categoryIncomeTax,
    estimateTaxPlanning,
    INITIAL_TAX_PLANNING_INPUT,
    planningMedicareLevy,
    planningMedicareSurcharge,
    seniorTaxOffset,
    seniorTransferBase,
    type TaxPlanningInput,
} from "./tax-planning";

const initial = { ...INITIAL_TAX_PLANNING_INPUT, useStandardDeduction: false };
function estimate(patch: Partial<TaxPlanningInput> = {}) {
    const result = estimateTaxPlanning({
        ...initial,
        salary: 100_000,
        ...patch,
    });
    if (result.status !== "estimated")
        throw new Error(result.reasons.join(" "));

    return result;
}

describe("income periods and earnings", () => {
    it.each([
        ["annual", 100, 100],
        ["monthly", 100, 1200],
        ["fortnightly", 100, 2600],
        ["weekly", 100, 5200],
        ["daily", 100, 26_000],
        ["hourly", 100, 197_600],
    ] as const)("annualises %s pay", (period, amount, annual) => {
        expect(annualiseIncome(amount, period, initial)).toBe(annual);
    });
    it("supports an extra payday and explicit part-time and purchased leave", () => {
        expect(
            estimate({ salary: 1000, period: "weekly", weeksPerYear: 53 })
                .cashSalary,
        ).toBe(53_000);
        expect(
            estimate({
                salary: 104_000,
                workFraction: 50,
                purchasedLeaveWeeks: 4,
            }).cashSalary,
        ).toBe(48_000);
    });
    it("keeps ordinary overtime super separate from non-ordinary overtime", () => {
        const overtime = [
            {
                id: "ordinary",
                hours: 2,
                hourlyRate: 50,
                weeks: 40,
                attractsSuper: true,
            },
            {
                id: "extra",
                hours: 1,
                hourlyRate: 100,
                weeks: 50,
                attractsSuper: false,
            },
        ];
        expect(estimate({ overtime })).toMatchObject({
            overtime: 9000,
            cashEarnings: 109_000,
            employerSuper: 12_480,
        });
    });
    it("annualises regular bonuses and applies the prior-year cap in each quarter", () => {
        expect(
            estimate({ bonus: 1000, bonusPeriod: "monthly" }).cashBonus,
        ).toBe(12_000);
        expect(
            estimate({
                year: "2025-26",
                salary: 200_000,
                bonus: 12_500,
                bonusPeriod: "quarterly",
            }).employerSuper,
        ).toBe(30_000);
    });
    it("does not tax a confirmed non-assessable allowance", () => {
        expect(
            estimate({ allowances: 1000, allowancesTaxable: false }),
        ).toMatchObject({
            cashEarnings: 101_000,
            taxableIncome: 100_000,
            employerSuper: 12_000,
        });
    });
    it("includes the taxable second job without a second tax-free threshold", () => {
        expect(
            estimate({ salary: 50_000, otherEmploymentIncome: 50_000 })
                .incomeTax,
        ).toBe(estimate().incomeTax);
    });
});

describe("residency and ordinary annual tax", () => {
    it.each(["2025-26", "2026-27"] as const)(
        "does not present a complete %s estimate without the exempt foreign employment rate calculation",
        (year) => {
            for (const exemptForeignIncome of [0.01, 30_000]) {
                const result = estimateTaxPlanning({
                    ...initial,
                    year,
                    salary: 60_000,
                    exemptForeignIncome,
                });
                expect(result).toMatchObject({
                    status: "unsupported",
                    reasons: [
                        expect.stringContaining("exempt foreign employment"),
                    ],
                });
                expect(result).not.toHaveProperty("annualTaxLiability");
                expect(result).not.toHaveProperty("annualTakeHome");
            }
        },
    );
    it("continues to include ordinary taxable foreign cash income", () => {
        expect(
            estimate({
                year: "2025-26",
                salary: 60_000,
                otherTaxableIncome: 30_000,
            }),
        ).toMatchObject({
            taxableIncome: 90_000,
            cashIncome: 90_000,
            annualTaxLiability: 19_588,
        });
    });
    it.each([
        [0, 0, 0],
        [45_000, 13_500, 6750],
        [135_000, 40_500, 33_750],
        [190_000, 60_850, 54_100],
        [190_001, 60_850.45, 54_100.45],
    ])(
        "checks foreign and working holiday boundaries at %s",
        (income, foreign, holiday) => {
            expect(
                categoryIncomeTax(income, "2026-27", "foreign-resident"),
            ).toBeCloseTo(foreign);
            expect(
                categoryIncomeTax(income, "2026-27", "working-holiday"),
            ).toBeCloseTo(holiday);
        },
    );
    it("applies current year tax and non-refundable offsets", () => {
        expect(estimate()).toMatchObject({
            incomeTax: 20_520,
            medicareLevy: 2000,
            annualTakeHome: 77_480,
        });
        expect(estimate({ salary: 0 })).toMatchObject({
            incomeTax: 0,
            litoApplied: 0,
            annualTakeHome: 0,
            effectiveTaxRate: 0,
        });
    });
    it("does not levy Medicare or LITO on a full-year foreign resident", () => {
        expect(
            estimate({
                salary: 30_000,
                category: "foreign-resident",
                hospitalCoverDays: 0,
            }),
        ).toMatchObject({
            incomeTax: 9000,
            medicareLevy: 0,
            medicareSurcharge: 0,
            litoApplied: 0,
        });
    });
    it("only charges a working holiday maker Medicare when selected", () => {
        expect(estimate({ category: "working-holiday" }).medicareLevy).toBe(0);
        expect(
            estimate({
                category: "working-holiday",
                workingHolidayResident: true,
            }).medicareLevy,
        ).toBe(2000);
    });
});

describe("super contribution and package accounting", () => {
    it("unpacks super from salary and bonus", () => {
        expect(
            estimate({
                salary: 112_000,
                salaryIncludesSuper: true,
                bonus: 11_200,
                bonusIncludesSuper: true,
            }),
        ).toMatchObject({
            cashSalary: 100_000,
            cashBonus: 10_000,
            employerSuper: 13_200,
        });
    });
    it("preserves whole-dollar taxable income after removing package super", () => {
        expect(
            estimate({ salary: 112_000, salaryIncludesSuper: true })
                .taxableIncome,
        ).toBe(100_000);
        expect(
            estimate({ salary: 112_000, salaryIncludesSuper: true })
                .annualTaxLiability,
        ).toBe(estimate().annualTaxLiability);
    });
    it("handles capped high-income packages and zero super without non-finite arithmetic", () => {
        expect(
            estimate({ salary: 350_000, salaryIncludesSuper: true }),
        ).toMatchObject({ employerSuper: 32_499.6, cashSalary: 317_500.4 });
        expect(
            estimate({
                employerSuperRate: 0,
                capEmployerSuper: false,
                salaryIncludesSuper: true,
            }),
        ).toMatchObject({ employerSuper: 0, cashSalary: 100_000 });
    });
    it("applies the prior-year quarterly bonus cap", () => {
        expect(
            estimate({ year: "2025-26", salary: 200_000, bonus: 50_000 }),
        ).toMatchObject({ employerSuper: 25_500 });
        expect(
            estimate({ year: "2026-27", salary: 200_000, bonus: 50_000 }),
        ).toMatchObject({ employerSuper: 30_000 });
    });
    it("retains employer super and adds deductions back for study-loan income", () => {
        expect(
            estimate({
                salarySacrifice: 10_000,
                personalDeductibleSuper: 5000,
                hasHelp: true,
                helpDebt: 100_000,
            }),
        ).toMatchObject({
            taxableIncome: 85_000,
            employerSuper: 12_000,
            repaymentIncome: 100_000,
            helpRepayment: 4570.8,
            concessionalContributions: 27_000,
        });
    });
    it("supports confirmed carry-forward capacity without hiding excess contributions", () => {
        expect(
            estimateTaxPlanning({
                ...initial,
                salary: 100_000,
                salarySacrifice: 30_000,
            }).status,
        ).toBe("unsupported");
        expect(
            estimate({ salarySacrifice: 30_000, carryForwardCap: 9500 })
                .remainingConcessionalCap,
        ).toBe(0);
    });
    it("taxes only contributions or threshold excess under Division 293", () => {
        expect(
            estimate({ salary: 240_000, employerSuperRate: 6.25 }),
        ).toMatchObject({ employerSuper: 15_000, division293: 750 });
        expect(estimate({ salary: 300_000 })).toMatchObject({
            division293: 4874.94,
        });
    });
    it("calculates LISTO and government co-contributions only after eligibility confirmation", () => {
        expect(estimate({ salary: 30_000, afterTaxSuper: 1000 })).toMatchObject(
            { listo: 0, coContribution: 0 },
        );
        expect(
            estimate({
                salary: 30_000,
                afterTaxSuper: 1000,
                governmentSuperEligible: true,
                coContributionEligible: true,
            }),
        ).toMatchObject({ listo: 500, coContribution: 500 });
        expect(
            estimate({
                salary: 49_293,
                afterTaxSuper: 1000,
                coContributionEligible: true,
            }).coContribution,
        ).toBe(500);
        expect(
            estimate({
                salary: 52_293,
                afterTaxSuper: 1000,
                coContributionEligible: true,
            }).coContribution,
        ).toBe(400);
        expect(
            estimate({
                salary: 64_293,
                afterTaxSuper: 1000,
                coContributionEligible: true,
            }).coContribution,
        ).toBe(0);
    });
    it.each([
        ["2025-26", 47_489, 1000, 500],
        ["2026-27", 49_294, 1000, 500],
        ["2026-27", 52_294, 1000, 400],
        ["2026-27", 30_000, 800.01, 400.05],
        ["2026-27", 30_000, 800.1, 400.05],
        ["2026-27", 30_000, 40.01, 20.05],
        ["2026-27", 30_000, 40, 20],
        ["2026-27", 30_000, 39.99, 20],
        ["2026-27", 30_000, 0, 0],
        ["2026-27", 64_292.99, 1000, 20],
        ["2026-27", 64_293, 1000, 0],
    ] as const)(
        "rounds %s co-contributions up to 5 cents at income %s and contribution %s",
        (year, salary, afterTaxSuper, expected) => {
            const result = estimate({
                year,
                salary,
                afterTaxSuper,
                coContributionEligible: true,
            });
            expect(result.coContribution).toBe(expected);
            expect(result.netSuper).toBeCloseTo(
                result.employerSuper +
                    afterTaxSuper -
                    result.superContributionsTax +
                    expected,
                2,
            );
        },
    );
    it("reduces the spouse contribution offset above the income threshold", () => {
        const spouse = {
            hasSpouse: true,
            spouseSuperContribution: 3000,
            spouseSuperOffsetEligible: true,
        };
        expect(estimate(spouse).spouseOffsetApplied).toBe(540);
        expect(
            estimate({ ...spouse, spouseContributionIncome: 38_000 })
                .spouseOffsetApplied,
        ).toBe(360);
        expect(
            estimate({ ...spouse, spouseContributionIncome: 40_000 })
                .spouseOffsetApplied,
        ).toBe(0);
    });
});

describe("Medicare family and surcharge calculations", () => {
    it("applies the single resident's Medicare phase-in in the annual estimate", () => {
        const boundaries = [
            [28_011, 0],
            [28_012, 0.1],
            [35_013, 700.2],
            [35_014, 700.28],
        ] as const;

        for (const [salary, levy] of boundaries)
            expect(estimate({ year: "2025-26", salary })).toMatchObject({
                taxableIncome: salary,
                medicareLevy: levy,
            });
    });

    it("allocates the whole family reduction when a spouse has no levy", () => {
        const household = {
            ...initial,
            hasSpouse: true,
            spouseTaxableIncome: 10_000,
        };
        expect(planningMedicareLevy(40_000, household, false)).toBeCloseTo(
            76.2,
        );
        expect(planningMedicareLevy(30_000, household, false)).toBe(0);
    });
    it("transfers an unused spouse reduction when their personal levy is shaded in", () => {
        const household = {
            ...initial,
            hasSpouse: true,
            spouseTaxableIncome: 29_000,
            dependentChildren: 3,
        };
        expect(planningMedicareLevy(40_000, household, false)).toBeCloseTo(
            393.7,
        );
    });
    it("uses senior thresholds only for an entitled taxpayer and applies exempt days", () => {
        expect(planningMedicareLevy(44_268, initial, true)).toBe(0);
        expect(
            planningMedicareLevy(
                100_000,
                { ...initial, medicareExemptionDays: 365 },
                false,
            ),
        ).toBe(0);
        expect(
            planningMedicareLevy(
                100_000,
                { ...initial, medicareHalfExemptionDays: 365 },
                false,
            ),
        ).toBe(1000);
    });
    it.each([
        [105_000, 0],
        [105_001, 0.01],
        [123_000, 0.01],
        [123_001, 0.0125],
        [164_000, 0.0125],
        [164_001, 0.015],
    ])("uses 2026–27 surcharge tier for %s", (income, rate) => {
        expect(
            planningMedicareSurcharge(income, income, 0, {
                ...initial,
                hospitalCoverDays: 0,
            }).rate,
        ).toBe(rate);
    });
    it("matches the ATO worked example with reportable fringe benefits", () => {
        expect(
            planningMedicareSurcharge(90_000, 117_000, 27_000, {
                ...initial,
                hospitalCoverDays: 0,
            }),
        ).toEqual({ rate: 0.01, amount: 1170 });
    });
    it("uses salary sacrifice to choose a surcharge tier but not to inflate the charge base", () => {
        expect(
            estimate({
                salary: 120_000,
                salarySacrifice: 10_000,
                hospitalCoverDays: 0,
            }),
        ).toMatchObject({ surchargeIncome: 120_000, medicareSurcharge: 1100 });
    });
    it("uses family income, extra-child thresholds and partial cover", () => {
        const family = {
            ...initial,
            hasSpouse: true,
            spouseMlsIncome: 100_000,
            dependentChildren: 2,
            hospitalCoverDays: 0,
        };
        expect(
            planningMedicareSurcharge(111_500, 111_500, 0, family).amount,
        ).toBe(0);
        expect(
            planningMedicareSurcharge(111_501, 111_501, 0, family).amount,
        ).toBe(1115.01);
        expect(
            planningMedicareSurcharge(120_000, 120_000, 0, {
                ...initial,
                hospitalCoverDays: 200,
            }).amount,
        ).toBeCloseTo(542.47);
    });
    it("exempts compulsory HELP when a low family-income Medicare reduction applies", () => {
        expect(
            estimate({
                salary: 80_000,
                salarySacrifice: 30_000,
                carryForwardCap: 7100,
                hasSpouse: true,
                hasHelp: true,
                helpDebt: 100_000,
            }),
        ).toMatchObject({ repaymentIncome: 80_000, helpRepayment: 0 });
    });
});

describe("senior offsets", () => {
    it("applies SAPTO before LITO in the statutory offset order", () => {
        expect(
            estimate({ salary: 30_000, seniorStatus: "single" }),
        ).toMatchObject({
            incomeTax: 0,
            seniorOffsetApplied: 1770,
            litoApplied: 0,
        });
    });
    it("matches the ATO transfer example including the recalculated phase-out threshold", () => {
        const household = {
            ...initial,
            hasSpouse: true,
            spouseSeniorEligible: true,
            seniorStatus: "illness-separated" as const,
            spouseTaxableIncome: 10_000,
            spouseMlsIncome: 10_000,
            spouseRebateIncome: 10_000,
        };
        expect(seniorTransferBase(48_000, "2025-26", household)).toBe(1440);
        expect(
            seniorTaxOffset(
                48_000,
                "2025-26",
                "illness-separated",
                10_000,
                1440,
            ),
        ).toBe(2469);
        expect(
            estimate({ ...household, year: "2025-26", salary: 48_000 }),
        ).toMatchObject({
            seniorTransferredBase: 1440,
            seniorOffsetApplied: 2469,
        });
    });
    it("limits transfers by donor income, exempt pensions and eligibility", () => {
        const household = {
            ...initial,
            hasSpouse: true,
            spouseSeniorEligible: true,
            seniorStatus: "couple" as const,
            spouseTaxableIncome: 6000,
            spouseRebateIncome: 6000,
        };
        expect(seniorTransferBase(40_000, "2026-27", household)).toBe(1602);
        expect(
            seniorTransferBase(40_000, "2026-27", {
                ...household,
                spouseExemptPensionIncome: 10_000,
            }),
        ).toBe(102);
        expect(
            seniorTransferBase(40_000, "2026-27", {
                ...household,
                spouseSeniorEligible: false,
            }),
        ).toBe(0);
        expect(seniorTransferBase(30_000, "2026-27", household)).toBe(0);
        expect(seniorTaxOffset(100_000, "2026-27", "couple", 0, 1602)).toBe(0);
    });
    it("matches the official 2025–26 example and rounds entitlement upwards", () => {
        expect(seniorTaxOffset(39_000, "2025-26", "single")).toBe(1720);
        expect(seniorTaxOffset(52_759, "2025-26", "single")).toBe(0);
    });
    it("derives 2026–27 thresholds from the legislated lower tax rate", () => {
        expect(seniorTaxOffset(36_034, "2026-27", "single")).toBe(2230);
        expect(seniorTaxOffset(53_874, "2026-27", "single")).toBe(0);
        expect(seniorTaxOffset(20_000, "2025-26", "couple", 67_620)).toBe(0);
    });
});

describe("income tests, credits and cash integrity", () => {
    it("applies the enacted standard work deduction without double-counting actual work expenses", () => {
        expect(estimate({ useStandardDeduction: true })).toMatchObject({
            standardDeduction: 1000,
            taxableIncome: 99_000,
        });
        expect(
            estimate({
                useStandardDeduction: true,
                workDeductions: 200,
                otherDeductions: 400,
            }),
        ).toMatchObject({ standardDeduction: 800, taxableIncome: 98_600 });
        expect(
            estimate({ useStandardDeduction: true, workDeductions: 1200 }),
        ).toMatchObject({ standardDeduction: 0, taxableIncome: 98_800 });
        expect(
            estimate({ useStandardDeduction: true, salary: 600 }),
        ).toMatchObject({ standardDeduction: 600, taxableIncome: 0 });
        expect(
            estimate({
                useStandardDeduction: true,
                salary: 0,
                businessIncome: 5000,
            }).standardDeduction,
        ).toBe(0);
        expect(
            estimate({ useStandardDeduction: true, year: "2025-26" })
                .standardDeduction,
        ).toBe(0);
        expect(
            estimate({
                useStandardDeduction: true,
                category: "foreign-resident",
            }).standardDeduction,
        ).toBe(0);
        expect(
            estimateTaxPlanning({
                ...INITIAL_TAX_PLANNING_INPUT,
                salary: 100_000,
            }),
        ).toMatchObject({ standardDeduction: 1000 });
    });
    it("keeps rental depreciation out of cash expenses while adding back the whole tax loss", () => {
        expect(
            estimate({
                rentalIncome: 10_000,
                rentalExpenses: 8000,
                rentalNonCashDeductions: 5000,
            }),
        ).toMatchObject({
            taxableIncome: 97_000,
            repaymentIncome: 100_000,
            cashIncome: 102_000,
        });
    });
    it("grosses up eligible dividends and refunds excess credits without inventing cash receipts", () => {
        expect(
            estimate({ salary: 0, dividends: 700, frankingCredits: 300 }),
        ).toMatchObject({
            taxableIncome: 1000,
            cashIncome: 700,
            annualTaxLiability: -300,
            annualTakeHome: 1000,
        });
    });
    it("treats net taxable capital gains as tax amounts rather than sale proceeds", () => {
        expect(estimate({ netCapitalGains: 10_000 })).toMatchObject({
            taxableIncome: 110_000,
            cashIncome: 100_000,
        });
    });
    it("adds net investment losses and full benefits back for HELP and MLS", () => {
        expect(
            estimate({
                rentalIncome: 10_000,
                rentalExpenses: 15_000,
                reportableFringeBenefits: 2000,
                exemptEmployerFringeBenefits: 10_000,
            }),
        ).toMatchObject({
            taxableIncome: 95_000,
            repaymentIncome: 112_000,
            surchargeIncome: 112_000,
            adjustedTaxableIncome: 107_300,
            cashIncome: 95_000,
        });
    });
    it("applies quote-based lease deductions and calculates a refund from entered payments", () => {
        const result = estimate({
            leasePreTax: 5000,
            leasePostTax: 2000,
            annualTaxPaid: 25_000,
        });
        expect(result.taxableIncome).toBe(95_000);
        expect(result.annualTakeHome).toBe(93_000 - result.annualTaxLiability);
        expect(result.estimatedRefund).toBe(25_000 - result.annualTaxLiability);
    });
    it("does not automatically offset a deferred business loss against salary", () => {
        expect(
            estimate({ businessIncome: 10_000, businessExpenses: 15_000 }),
        ).toMatchObject({ taxableIncome: 100_000, cashIncome: 95_000 });
        expect(
            estimate({
                businessIncome: 10_000,
                businessExpenses: 15_000,
                businessLossApplied: 5000,
            }).taxableIncome,
        ).toBe(95_000);
    });
    it("caps non-refundable offsets separately from refundable credits", () => {
        expect(
            estimate({
                salary: 20_000,
                otherNonRefundableOffsets: 10_000,
                otherRefundableOffsets: 500,
            }),
        ).toMatchObject({
            incomeTax: 0,
            otherOffsetsApplied: 0,
            annualTaxLiability: -500,
        });
    });
    it("allows a verified foreign tax offset against Medicare but not study loans or a refund", () => {
        expect(
            estimate({
                salary: 100_000,
                foreignTaxOffset: 30_000,
                hasHelp: true,
                helpDebt: 10_000,
            }),
        ).toMatchObject({
            foreignTaxOffsetApplied: 22_520,
            annualTaxLiability: 4570.8,
        });
        expect(
            estimate({
                salary: 30_000,
                otherNonRefundableOffsets: 5000,
                foreignTaxOffset: 1000,
            }),
        ).toMatchObject({
            foreignTaxOffsetApplied: 198.9,
            annualTaxLiability: 0,
        });
    });
    it("rejects malformed, contradictory and out-of-scope inputs", () => {
        for (const patch of [
            { salary: Number.NaN },
            { workFraction: 101 },
            { dependentChildren: 1.5 },
            { medicareExemptionDays: 300, medicareHalfExemptionDays: 100 },
            {
                hasSpouse: true,
                spouseTaxableIncome: 50_000,
                spouseMlsIncome: 0,
            },
        ]) {
            expect(() => estimate(patch)).toThrow();
        }
        expect(
            estimateTaxPlanning({
                ...initial,
                salary: 10_000,
                salarySacrifice: 10_001,
            }).status,
        ).toBe("unsupported");
        expect(
            estimateTaxPlanning({
                ...initial,
                salary: 10_000,
                personalDeductibleSuper: 10_001,
            }).status,
        ).toBe("unsupported");
        expect(
            estimateTaxPlanning({
                ...initial,
                category: "working-holiday",
                dividends: 100,
            }).status,
        ).toBe("unsupported");
        expect(
            estimateTaxPlanning({
                ...initial,
                category: "foreign-resident",
                interest: 100,
            }).status,
        ).toBe("unsupported");
    });
});
