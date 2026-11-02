import type { TaxYear } from "./tax";
import { boundedInteger, boundedNumber, roundMoney } from "./validation";

export const FAMILY_BENEFITS_RULES_VERSION = "AU-FTB-2026-10-18.1";
export const FAMILY_BENEFITS_SOURCES = [
    {
        title: "Current FTB rates and thresholds",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/1/20",
    },
    {
        title: "Historical Part A rates",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/6/1",
    },
    {
        title: "Historical Part B rates",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/6/3",
    },
    {
        title: "Shared-care percentages",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/1/31",
    },
    {
        title: "Shared-care calculations",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/1/30",
    },
    {
        title: "Part A income tests",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/8/20",
    },
    {
        title: "Child-support income test",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/7/10",
    },
    {
        title: "Child-support income ceilings",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/7/03",
    },
    {
        title: "Part B eligibility and shared care",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/9/10",
    },
    {
        title: "Part B income tests",
        url: "https://guides.dss.gov.au/family-assistance-guide/3/1/9/20",
    },
    {
        title: "Income-support exemptions",
        url: "https://guides.dss.gov.au/family-assistance-guide/6/4/2/20",
    },
    {
        title: "Eligible children",
        url: "https://guides.dss.gov.au/family-assistance-guide/2/1/1/10",
    },
] as const;

interface FamilyBenefitRates {
    under13: number;
    older: number;
    base: number;
    lowerIncome: number;
    higherIncome: number;
    supplementA: number;
    under5B: number;
    olderB: number;
    primaryIncomeB: number;
    secondaryIncomeB: number;
    supplementB: number;
    maintenanceBasic: number;
    maintenanceAdditional: number;
}

// DSS annual rates; historical fortnightly rates annualised at 365 / 14.
const RATES: Record<TaxYear, FamilyBenefitRates> = {
    "2025-26": {
        under13: 5927.6,
        older: 7712.45,
        base: 1901.65,
        lowerIncome: 66722,
        higherIncome: 118771,
        supplementA: 938.05,
        under5B: 5040.65,
        olderB: 3518.6,
        primaryIncomeB: 120007,
        secondaryIncomeB: 6935,
        supplementB: 459.9,
        maintenanceBasic: 2003.85,
        maintenanceAdditional: 667.95,
    },
    "2026-27": {
        under13: 6139.3,
        older: 7989.85,
        base: 1971,
        lowerIncome: 69131,
        higherIncome: 123078,
        supplementA: 970.9,
        under5B: 5223.15,
        olderB: 3646.35,
        primaryIncomeB: 124327,
        secondaryIncomeB: 7154,
        supplementB: 478.15,
        maintenanceBasic: 2080.5,
        maintenanceAdditional: 693.5,
    },
};

export interface FamilyBenefitChild {
    id: string;
    /** Age during the modelled period; use a separate scenario when age changes. */
    age: number;
    /** Assessed whole-number care percentage, including a current partner's care. */
    carePercent: number;
    /** Senior secondary study, or an accepted study exemption, for ages 16+. */
    secondaryStudent?: boolean;
    /** Includes a disqualifying pension, benefit or prescribed education payment. */
    receivesIncomeSupport?: boolean;
    /** At age 19, explicitly confirm the calendar year of the 19th birthday has not ended. */
    age19CalendarYearEligible?: boolean;
    /** At age 18, explicitly confirm the calendar year of the 18th birthday has not ended. */
    age18CalendarYearEligible?: boolean;
    maintenanceAction?: "not-required" | "met" | "exempt" | "not-met";
    maintenanceCaseId?: string;
}

export interface FamilyBenefitMaintenanceCase {
    id: string;
    /** Assessable annual child support, including deemed private-collect entitlement. */
    annualAmount: number;
    recipient: "self" | "partner";
    /** Optional assessed allocation, covering every child in this case and summing to annualAmount. */
    childAmounts?: Readonly<Record<string, number>>;
}

export interface FamilyBenefitsInput {
    year: TaxYear;
    /** Final FTB ATI: include relevant tax-free pensions and deduct child support paid. */
    adjustedTaxableIncome: number;
    spouseAdjustedTaxableIncome: number;
    partnered: boolean;
    children: readonly FamilyBenefitChild[];
    residencyEligible: boolean;
    /** Assumes income confirmation, lodgement and reconciliation requirements are met. */
    supplementsEligible: boolean;
    maintenanceCases?: readonly FamilyBenefitMaintenanceCase[];
    grandparentCarer?: boolean;
    /** Distinct days when parental leave pay is payable to either member of the couple. */
    paidParentalLeaveDays?: number;
    /** Confirmed full-year non-nil qualifying income support; does not exempt maintenance or A supplement. */
    incomeSupportExemptA?: boolean;
    /** Confirmed full-year primary-earner exemption; B secondary-earner test still applies. */
    incomeSupportExemptB?: boolean;
    /** Confirmed exemption from maintenance income testing, such as qualifying blindness provisions. */
    maintenanceIncomeExempt?: boolean;
}

export interface FamilyBenefitChildEstimate {
    id: string;
    sharePercent: number;
    /** Child-level eligibility before household income tests. */
    eligibleA: boolean;
    /** Child-level eligibility before household income and youngest-child rules. */
    eligibleB: boolean;
    maximumA: number;
    baseA: number;
    supplementA: number;
    reasons: string[];
}

export interface FamilyBenefitsEstimate {
    /** Standard annual payments, excluding year-end supplements. */
    annualA: number;
    annualB: number;
    supplementA: number;
    supplementB: number;
    supplements: number;
    total: number;
    familyAdjustedTaxableIncome: number;
    maintenanceIncomeFreeArea: number;
    /** Actual Part A reduction after income testing and the applicable base-rate floor. */
    maintenanceReduction: number;
    children: FamilyBenefitChildEstimate[];
    assumptions: readonly string[];
    limitations: readonly string[];
}

const ASSUMPTIONS = [
    "A full year with the entered ages, relationship, assessed care and eligibility; birthday, study and care changes need separate period calculations.",
    "Residence, waiting-period, legal-care, immunisation and health-check requirements are met for every included child.",
    "Income is final Family Tax Benefit adjusted taxable income, including relevant tax-free pensions and foreign income, reportable benefits and super, investment losses, less child support paid.",
    "Child support is the assessable amount, which can be the full entitlement for private collection. Case amounts are split equally unless assessed child allocations are supplied.",
    "Maintenance action requirements are satisfied, exempt or not required unless a child is marked as not meeting them.",
] as const;

const LIMITATIONS = [
    "This estimates standard Part A, Part B and their annual supplements. Rent Assistance, newborn payments, multiple-birth allowance and grandfathered Energy Supplement are not included.",
    "Return-to-work concessions, maintenance arrears credits, special maintenance agreements, three-or-more-carer determinations and split claims within blended couples need a Services Australia assessment.",
    "Partial-year income-support exemptions, health-check or immunisation reductions, bereavement and overseas-absence rules are not calculated.",
    "Supplements are payable after reconciliation and may offset debts. Daily payment rounding and changes during the year can make actual payments differ.",
] as const;

/** Converts assessed care to the statutory FTB share for ordinary shared-care arrangements. */
export function familyBenefitShare(carePercent: number): number {
    boundedInteger(carePercent, "Care percentage", 0, 100);
    if (carePercent < 35) return 0;
    if (carePercent <= 47) return 25 + (carePercent - 35) * 2;
    if (carePercent <= 52) return 50;
    if (carePercent <= 65) return 51 + (carePercent - 53) * 2;

    return 100;
}

function validateInput(input: FamilyBenefitsInput): FamilyBenefitRates {
    if (!Object.hasOwn(RATES, input.year))
        throw new RangeError("Only 2025–26 and 2026–27 are supported.");
    boundedNumber(input.adjustedTaxableIncome, "Adjusted taxable income");
    boundedNumber(
        input.spouseAdjustedTaxableIncome,
        "Partner adjusted taxable income",
    );
    boundedInteger(
        input.paidParentalLeaveDays ?? 0,
        "Parental leave pay days",
        0,
        365,
    );
    boundedInteger(input.children.length, "Number of children", 0, 30);
    boundedInteger(
        input.maintenanceCases?.length ?? 0,
        "Number of child-support cases",
        0,
        30,
    );
    const childIds = new Set<string>();
    const caseIds = new Set<string>();
    for (const child of input.children) {
        if (!child.id || childIds.has(child.id))
            throw new RangeError("Child identifiers must be unique.");
        childIds.add(child.id);
        boundedInteger(child.age, "Child age", 0, 25);
        familyBenefitShare(child.carePercent);
        if (
            child.maintenanceAction &&
            !["not-required", "met", "exempt", "not-met"].includes(
                child.maintenanceAction,
            )
        )
            throw new RangeError("Invalid maintenance action status.");
    }
    for (const item of input.maintenanceCases ?? []) {
        if (!item.id || caseIds.has(item.id))
            throw new RangeError(
                "Child-support case identifiers must be unique.",
            );
        caseIds.add(item.id);
        boundedNumber(item.annualAmount, "Assessable child support");
        if (item.recipient !== "self" && item.recipient !== "partner")
            throw new RangeError("Invalid child-support recipient.");
        if (!input.partnered && item.recipient === "partner")
            throw new RangeError(
                "Partner child support requires a partnered household.",
            );
        const children = input.children.filter(
            (child) => child.maintenanceCaseId === item.id,
        );
        if (!children.length)
            throw new RangeError(
                "Each child-support case must identify its children.",
            );
        if (item.childAmounts) {
            if (
                Object.keys(item.childAmounts).length !== children.length ||
                children.some(
                    (child) =>
                        !Object.hasOwn(item.childAmounts ?? {}, child.id),
                )
            )
                throw new RangeError(
                    "Child-support allocations must cover exactly the case's children.",
                );
            const allocated = Object.values(item.childAmounts).reduce(
                (sum, amount) =>
                    sum + boundedNumber(amount, "Child-support allocation"),
                0,
            );
            if (Math.abs(allocated - item.annualAmount) > 0.005)
                throw new RangeError(
                    "Child-support allocations must equal the case total.",
                );
        }
    }
    if (
        input.children.some(
            (child) =>
                child.maintenanceCaseId &&
                !caseIds.has(child.maintenanceCaseId),
        )
    )
        throw new RangeError("A child's child-support case is missing.");

    return RATES[input.year];
}

function childEstimate(
    child: FamilyBenefitChild,
    input: FamilyBenefitsInput,
    rates: FamilyBenefitRates,
    familyIncome: number,
): FamilyBenefitChildEstimate {
    const sharePercent = familyBenefitShare(child.carePercent);
    const reasons: string[] = [];
    if (!input.residencyEligible)
        reasons.push("Residence or waiting-period requirements are not met.");
    if (!sharePercent)
        reasons.push("Less than 35% care does not qualify for standard FTB.");
    if (child.receivesIncomeSupport)
        reasons.push("The child receives a payment that excludes FTB.");
    if (child.age >= 16 && !child.secondaryStudent)
        reasons.push(
            "Senior secondary study or an accepted exemption is required from age 16.",
        );
    if (
        child.age > 19 ||
        (child.age === 19 && !child.age19CalendarYearEligible)
    )
        reasons.push(
            "Part A ends after the calendar year of the 19th birthday.",
        );
    const eligibleA = !reasons.length;
    const eligibleB =
        eligibleA &&
        child.age <= 18 &&
        (child.age !== 18 || child.age18CalendarYearEligible === true);
    if (eligibleA && !eligibleB)
        reasons.push(
            "Part B ends after the calendar year of the 18th birthday.",
        );
    if (eligibleA && child.maintenanceAction === "not-met")
        reasons.push(
            "Maintenance action requirements are not met; Part A is limited to the base rate.",
        );
    const share = eligibleA ? sharePercent / 100 : 0;

    return {
        id: child.id,
        sharePercent,
        eligibleA,
        eligibleB,
        maximumA:
            share *
            (child.maintenanceAction === "not-met"
                ? rates.base
                : child.age < 13
                  ? rates.under13
                  : rates.older),
        baseA: share * rates.base,
        supplementA:
            input.supplementsEligible && familyIncome <= 80000
                ? share * rates.supplementA
                : 0,
        reasons,
    };
}

function maintenanceTest(
    input: FamilyBenefitsInput,
    children: FamilyBenefitChildEstimate[],
    rates: FamilyBenefitRates,
    aboveHigherIncome: boolean,
) {
    if (input.maintenanceIncomeExempt) return { freeArea: 0, reduction: 0 };
    const cases = (input.maintenanceCases ?? [])
        .map((item) => {
            const linked = input.children.filter(
                (child) => child.maintenanceCaseId === item.id,
            );
            const assessed = linked.flatMap((child) => {
                const estimate = children.find(
                    (result) => result.id === child.id,
                );
                if (
                    !estimate?.eligibleA ||
                    child.maintenanceAction === "not-met"
                )
                    return [];
                const amount =
                    item.childAmounts?.[child.id] ??
                    item.annualAmount / linked.length;

                return amount > 0 ? [{ estimate, amount }] : [];
            });

            return { ...item, assessed };
        })
        .filter((item) => item.assessed.length > 0);
    if (!cases.length) return { freeArea: 0, reduction: 0 };
    const bothReceive =
        input.partnered &&
        new Set(cases.map((item) => item.recipient)).size === 2;
    const basic = rates.maintenanceBasic * (bothReceive ? 2 : 1);
    const childCount = cases.reduce(
        (sum, item) => sum + item.assessed.length,
        0,
    );
    const freeArea = basic + (childCount - 1) * rates.maintenanceAdditional;
    const assessedIncome = cases.reduce((sum, item) => {
        const caseFreeArea =
            cases.length === 1
                ? freeArea
                : (basic - rates.maintenanceAdditional) / cases.length +
                  item.assessed.length * rates.maintenanceAdditional;
        const maximumReduction = item.assessed.reduce(
            (total, { estimate }) =>
                total +
                (aboveHigherIncome
                    ? estimate.maximumA + estimate.supplementA
                    : estimate.maximumA - estimate.baseA),
            0,
        );
        const ceiling = maximumReduction * 2 + caseFreeArea;

        return (
            sum +
            Math.min(
                ceiling,
                item.assessed.reduce((total, child) => total + child.amount, 0),
            )
        );
    }, 0);

    return {
        freeArea,
        reduction: Math.max(0, assessedIncome - freeArea) * 0.5,
    };
}

function partA(
    input: FamilyBenefitsInput,
    children: FamilyBenefitChildEstimate[],
    rates: FamilyBenefitRates,
    income: number,
) {
    const maximum = children.reduce((sum, child) => sum + child.maximumA, 0);
    const base = children.reduce((sum, child) => sum + child.baseA, 0);
    const aboveHigherIncome =
        !input.incomeSupportExemptA && income > rates.higherIncome;
    const maintenance = maintenanceTest(
        input,
        children,
        rates,
        aboveHigherIncome,
    );
    const lowerReduction = input.incomeSupportExemptA
        ? 0
        : Math.max(
              0,
              Math.min(income, rates.higherIncome) - rates.lowerIncome,
          ) * 0.2;
    const higherReduction = aboveHigherIncome
        ? (income - rates.higherIncome) * 0.3
        : 0;
    const method1 =
        maximum - lowerReduction - higherReduction - maintenance.reduction;
    const method2 = base - higherReduction;
    const annual = Math.max(0, method1, method2);
    const beforeMaintenance = Math.max(
        0,
        maximum - lowerReduction - higherReduction,
        method2,
    );

    return {
        annual,
        maintenance: {
            freeArea: maintenance.freeArea,
            reduction: beforeMaintenance - annual,
        },
    };
}

function partB(
    input: FamilyBenefitsInput,
    children: FamilyBenefitChildEstimate[],
    rates: FamilyBenefitRates,
) {
    const eligible = input.children.filter((child) =>
        children.some((result) => result.id === child.id && result.eligibleB),
    );
    if (
        !eligible.length ||
        (input.partnered &&
            !input.grandparentCarer &&
            eligible.every((child) => child.age >= 13))
    )
        return { annual: 0, supplement: 0 };
    const primary = input.partnered
        ? Math.max(
              input.adjustedTaxableIncome,
              input.spouseAdjustedTaxableIncome,
          )
        : input.adjustedTaxableIncome;
    if (!input.incomeSupportExemptB && primary > rates.primaryIncomeB)
        return { annual: 0, supplement: 0 };
    const maximum = Math.max(
        ...eligible.map(
            (child) =>
                ((child.age < 5 ? rates.under5B : rates.olderB) *
                    familyBenefitShare(child.carePercent)) /
                100,
        ),
    );
    const supplement = input.supplementsEligible
        ? (rates.supplementB *
              Math.max(
                  ...eligible.map((child) =>
                      familyBenefitShare(child.carePercent),
                  ),
              )) /
          100
        : 0;
    const secondary = Math.min(
        input.adjustedTaxableIncome,
        input.spouseAdjustedTaxableIncome,
    );
    const reduction = input.partnered
        ? Math.max(0, secondary - rates.secondaryIncomeB) * 0.2
        : 0;
    const payableFraction = (365 - (input.paidParentalLeaveDays ?? 0)) / 365;
    const annual = Math.max(0, maximum - reduction) * payableFraction;
    const reconciled =
        Math.max(0, maximum + supplement - reduction) * payableFraction;

    return { annual, supplement: reconciled - annual };
}

/**
 * Annual standard FTB estimate for a constant household scenario, not an eligibility determination.
 * Child-support cases are capped separately so support for one child cannot remove another's entitlement.
 */
export function estimateFamilyBenefits(
    input: FamilyBenefitsInput,
): FamilyBenefitsEstimate {
    const rates = validateInput(input);
    const income =
        input.adjustedTaxableIncome +
        (input.partnered ? input.spouseAdjustedTaxableIncome : 0);
    const children = input.children.map((child) =>
        childEstimate(child, input, rates, income),
    );
    const a = partA(input, children, rates, income);
    const b = partB(input, children, rates);
    const annualA = roundMoney(a.annual);
    const annualB = roundMoney(b.annual);
    const supplementA = roundMoney(
        children.reduce((sum, child) => sum + child.supplementA, 0),
    );
    const supplementB = roundMoney(b.supplement);
    const supplements = roundMoney(supplementA + supplementB);

    return {
        annualA,
        annualB,
        supplementA,
        supplementB,
        supplements,
        total: roundMoney(annualA + annualB + supplements),
        familyAdjustedTaxableIncome: roundMoney(income),
        maintenanceIncomeFreeArea: roundMoney(a.maintenance.freeArea),
        maintenanceReduction: roundMoney(a.maintenance.reduction),
        children: children.map((child) => ({
            ...child,
            maximumA: roundMoney(child.maximumA),
            baseA: roundMoney(child.baseA),
            supplementA: roundMoney(child.supplementA),
        })),
        assumptions: ASSUMPTIONS,
        limitations: LIMITATIONS,
    };
}
