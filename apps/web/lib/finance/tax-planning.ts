import {
    helpRepayment,
    lowIncomeTaxOffset,
    residentIncomeTax,
    type TaxYear,
} from "./tax";
import { boundedInteger, boundedNumber, roundMoney } from "./validation";

export type IncomePeriod =
    | "annual"
    | "monthly"
    | "fortnightly"
    | "weekly"
    | "daily"
    | "hourly";
export type TaxCategory = "resident" | "foreign-resident" | "working-holiday";
export type SeniorStatus = "none" | "single" | "couple" | "illness-separated";
export type BonusPeriod =
    | "annual"
    | "quarterly"
    | "monthly"
    | "fortnightly"
    | "weekly";

export interface OvertimeIncome {
    id: string;
    hours: number;
    hourlyRate: number;
    weeks: number;
    attractsSuper: boolean;
}

export interface TaxPlanningInput {
    year: TaxYear;
    category: TaxCategory;
    salary: number;
    period: IncomePeriod;
    weeksPerYear: number;
    daysPerWeek: number;
    hoursPerWeek: number;
    workFraction: number;
    purchasedLeaveWeeks: number;
    salaryIncludesSuper: boolean;
    bonus: number;
    bonusPeriod: BonusPeriod;
    bonusIncludesSuper: boolean;
    bonusAttractsSuper: boolean;
    sacrificeBonus: boolean;
    overtime: OvertimeIncome[];
    allowances: number;
    allowancesTaxable: boolean;
    allowancesAttractSuper: boolean;
    otherEmploymentIncome: number;
    employerSuperRate: number;
    capEmployerSuper: boolean;
    salarySacrifice: number;
    personalDeductibleSuper: number;
    afterTaxSuper: number;
    carryForwardCap: number;
    governmentSuperEligible: boolean;
    coContributionEligible: boolean;
    spouseSuperContribution: number;
    spouseSuperOffsetEligible: boolean;
    spouseContributionIncome: number;
    workDeductions: number;
    useStandardDeduction: boolean;
    otherDeductions: number;
    otherSalarySacrifice: number;
    leasePreTax: number;
    leasePostTax: number;
    reportableFringeBenefits: number;
    exemptEmployerFringeBenefits: number;
    interest: number;
    dividends: number;
    frankingCredits: number;
    netCapitalGains: number;
    businessIncome: number;
    businessExpenses: number;
    businessLossApplied: number;
    rentalIncome: number;
    rentalExpenses: number;
    rentalNonCashDeductions: number;
    investmentExpenses: number;
    otherTaxableIncome: number;
    exemptForeignIncome: number;
    otherNonRefundableOffsets: number;
    foreignTaxOffset: number;
    otherRefundableOffsets: number;
    hasSpouse: boolean;
    spouseTaxableIncome: number;
    spouseMlsIncome: number;
    spouseRebateIncome: number;
    spouseSeniorEligible: boolean;
    spouseMedicareExempt: boolean;
    dependentChildren: number;
    medicareExemptionDays: number;
    medicareHalfExemptionDays: number;
    hospitalCoverDays: number;
    workingHolidayResident: boolean;
    seniorStatus: SeniorStatus;
    calculateSeniorTransfer: boolean;
    spouseExemptPensionIncome: number;
    transferredSeniorOffset: number;
    hasHelp: boolean;
    helpDebt: number;
    annualTaxPaid: number;
}

export const INITIAL_TAX_PLANNING_INPUT: TaxPlanningInput = {
    year: "2026-27",
    category: "resident",
    salary: 0,
    period: "annual",
    weeksPerYear: 52,
    daysPerWeek: 5,
    hoursPerWeek: 38,
    workFraction: 100,
    purchasedLeaveWeeks: 0,
    salaryIncludesSuper: false,
    bonus: 0,
    bonusPeriod: "annual",
    bonusIncludesSuper: false,
    bonusAttractsSuper: true,
    sacrificeBonus: false,
    overtime: [],
    allowances: 0,
    allowancesTaxable: true,
    allowancesAttractSuper: false,
    otherEmploymentIncome: 0,
    employerSuperRate: 12,
    capEmployerSuper: true,
    salarySacrifice: 0,
    personalDeductibleSuper: 0,
    afterTaxSuper: 0,
    carryForwardCap: 0,
    governmentSuperEligible: false,
    coContributionEligible: false,
    spouseSuperContribution: 0,
    spouseSuperOffsetEligible: false,
    spouseContributionIncome: 0,
    workDeductions: 0,
    useStandardDeduction: true,
    otherDeductions: 0,
    otherSalarySacrifice: 0,
    leasePreTax: 0,
    leasePostTax: 0,
    reportableFringeBenefits: 0,
    exemptEmployerFringeBenefits: 0,
    interest: 0,
    dividends: 0,
    frankingCredits: 0,
    netCapitalGains: 0,
    businessIncome: 0,
    businessExpenses: 0,
    businessLossApplied: 0,
    rentalIncome: 0,
    rentalExpenses: 0,
    rentalNonCashDeductions: 0,
    investmentExpenses: 0,
    otherTaxableIncome: 0,
    exemptForeignIncome: 0,
    otherNonRefundableOffsets: 0,
    foreignTaxOffset: 0,
    otherRefundableOffsets: 0,
    hasSpouse: false,
    spouseTaxableIncome: 0,
    spouseMlsIncome: 0,
    spouseRebateIncome: 0,
    spouseSeniorEligible: false,
    spouseMedicareExempt: false,
    dependentChildren: 0,
    medicareExemptionDays: 0,
    medicareHalfExemptionDays: 0,
    hospitalCoverDays: 365,
    workingHolidayResident: false,
    seniorStatus: "none",
    calculateSeniorTransfer: true,
    spouseExemptPensionIncome: 0,
    transferredSeniorOffset: 0,
    hasHelp: false,
    helpDebt: 0,
    annualTaxPaid: 0,
};

export const TAX_PLANNING_VERSION = "AU-income-planning-2026-10-21.1";
export const TAX_PLANNING_RULES = {
    "2025-26": {
        concessionalCap: 30_000,
        nonConcessionalCap: 120_000,
        superBase: 250_000,
        coContributionLower: 47_488,
        mls: [101_000, 118_000, 158_000],
        firstRate: 0.16,
    },
    "2026-27": {
        concessionalCap: 32_500,
        nonConcessionalCap: 130_000,
        superBase: 270_830,
        coContributionLower: 49_293,
        mls: [105_000, 123_000, 164_000],
        firstRate: 0.15,
    },
} as const;

/** Converts the entered pay rate using explicit working-year assumptions. */
export function annualiseIncome(
    amount: number,
    period: IncomePeriod,
    input: Pick<
        TaxPlanningInput,
        "weeksPerYear" | "daysPerWeek" | "hoursPerWeek"
    >,
): number {
    boundedNumber(amount, "Income");
    boundedNumber(input.weeksPerYear, "Weeks per year", 1, 53);
    boundedNumber(input.daysPerWeek, "Days per week", 1, 7);
    boundedNumber(input.hoursPerWeek, "Hours per week", 1, 168);
    const factors: Record<IncomePeriod, number> = {
        annual: 1,
        monthly: 12,
        fortnightly: input.weeksPerYear / 2,
        weekly: input.weeksPerYear,
        daily: input.weeksPerYear * input.daysPerWeek,
        hourly: input.weeksPerYear * input.hoursPerWeek,
    };
    if (!Object.hasOwn(factors, period))
        throw new RangeError("Choose a supported pay period.");

    return amount * factors[period];
}

/** Full-year adult tax; working holiday rates apply only to working holiday taxable income. */
export function categoryIncomeTax(
    income: number,
    year: TaxYear,
    category: TaxCategory,
): number {
    boundedNumber(income, "Taxable income");
    if (!Object.hasOwn(TAX_PLANNING_RULES, year))
        throw new RangeError("Choose a supported financial year.");
    if (category === "resident") return residentIncomeTax(income, year);
    if (category !== "foreign-resident" && category !== "working-holiday")
        throw new RangeError("Choose a supported tax category.");
    const taxable = Math.floor(income);

    return (
        Math.min(taxable, 45_000) *
            (category === "working-holiday" ? 0.15 : 0.3) +
        Math.max(0, Math.min(taxable, 135_000) - 45_000) * 0.3 +
        Math.max(0, Math.min(taxable, 190_000) - 135_000) * 0.37 +
        Math.max(0, taxable - 190_000) * 0.45
    );
}

/** Regulations 9–11 use the historic $445 rebate in the SAPTO threshold formula. */
export function seniorTaxOffset(
    income: number,
    year: TaxYear,
    status: SeniorStatus,
    spouseIncome = 0,
    transferredBase = 0,
): number {
    boundedNumber(income, "Rebate income");
    boundedNumber(spouseIncome, "Spouse rebate income");
    if (status === "none") return 0;
    const maximums = { single: 2230, couple: 1602, "illness-separated": 2040 };
    if (
        !Object.hasOwn(maximums, status) ||
        !Object.hasOwn(TAX_PLANNING_RULES, year)
    )
        throw new RangeError("Choose supported senior offset settings.");
    const maximum = maximums[status];
    boundedNumber(
        transferredBase,
        "Transferred SAPTO base",
        0,
        status === "single" ? 0 : maximum,
    );
    const threshold = seniorRebateThreshold(maximum, year);
    const cutoff = threshold + maximum / 0.125;
    if (status !== "single" && income + spouseIncome >= cutoff * 2) return 0;
    const adjustedMaximum = maximum + transferredBase;
    const adjustedThreshold = seniorRebateThreshold(adjustedMaximum, year);

    return Math.ceil(
        Math.max(
            0,
            adjustedMaximum - Math.max(0, income - adjustedThreshold) * 0.125,
        ),
    );
}

function seniorRebateThreshold(maximum: number, year: TaxYear): number {
    const rate = TAX_PLANNING_RULES[year].firstRate;
    const first = 18_200 + (445 + maximum) / rate;

    return Math.ceil(
        first <= 37_000
            ? first
            : (rate * 18_200 + 445 + maximum + 37_000 * (0.315 - rate)) / 0.315,
    );
}

/** Regulation 12's historic $6,000/15% transfer formula deliberately differs from current tax brackets. */
export function seniorTransferBase(
    income: number,
    year: TaxYear,
    input: Pick<
        TaxPlanningInput,
        | "seniorStatus"
        | "hasSpouse"
        | "spouseSeniorEligible"
        | "spouseRebateIncome"
        | "spouseTaxableIncome"
        | "spouseExemptPensionIncome"
    >,
): number {
    if (
        !input.hasSpouse ||
        !input.spouseSeniorEligible ||
        input.seniorStatus === "none" ||
        input.seniorStatus === "single"
    )
        return 0;
    const maximum = input.seniorStatus === "illness-separated" ? 2040 : 1602;
    const own = seniorTaxOffset(
        income,
        year,
        input.seniorStatus,
        input.spouseRebateIncome,
    );
    const spouse = seniorTaxOffset(
        input.spouseRebateIncome,
        year,
        input.seniorStatus,
        income,
    );
    if (own >= maximum || spouse === 0) return 0;
    const donorIncome =
        input.spouseTaxableIncome + input.spouseExemptPensionIncome;

    return roundMoney(
        Math.max(0, maximum - Math.max(0, donorIncome - 6000) * 0.15),
    );
}

/** Section 8 apportions the family reduction, transferring any unused spouse share. */
export function planningMedicareLevy(
    income: number,
    input: Pick<
        TaxPlanningInput,
        | "hasSpouse"
        | "spouseTaxableIncome"
        | "spouseSeniorEligible"
        | "spouseMedicareExempt"
        | "dependentChildren"
        | "medicareExemptionDays"
        | "medicareHalfExemptionDays"
    >,
    seniorEntitlement: boolean,
): number {
    const taxable = Math.floor(income);
    const singleThreshold = seniorEntitlement ? 44_268 : 28_011;
    let levy = Math.min(
        taxable * 0.02,
        Math.max(0, taxable - singleThreshold) * 0.1,
    );
    if (input.hasSpouse || input.dependentChildren > 0) {
        const familyIncome =
            taxable +
            (input.hasSpouse ? Math.floor(input.spouseTaxableIncome) : 0);
        const threshold =
            (seniorEntitlement ? 61_623 : 47_238) +
            input.dependentChildren * 4338;
        if (familyIncome <= threshold) levy = 0;
        else {
            const spouseIncome = input.hasSpouse
                ? Math.floor(input.spouseTaxableIncome)
                : 0;
            const spouseThreshold = input.spouseSeniorEligible
                ? 44_268
                : 28_011;
            const spouseLevy = input.spouseMedicareExempt
                ? 0
                : Math.min(
                      spouseIncome * 0.02,
                      Math.max(0, spouseIncome - spouseThreshold) * 0.1,
                  );
            const reduction = Math.max(
                0,
                familyIncome * 0.02 - (familyIncome - threshold) * 0.1,
            );
            const ownReduction =
                spouseLevy > 0
                    ? (reduction * taxable) / familyIncome
                    : reduction;
            const spouseFamilyThreshold =
                (input.spouseSeniorEligible ? 61_623 : 47_238) +
                input.dependentChildren * 4338;
            const spouseReduction =
                (Math.max(
                    0,
                    familyIncome * 0.02 -
                        Math.max(0, familyIncome - spouseFamilyThreshold) * 0.1,
                ) *
                    spouseIncome) /
                familyIncome;
            const transferredReduction =
                spouseLevy > 0 ? Math.max(0, spouseReduction - spouseLevy) : 0;
            levy = Math.max(0, levy - ownReduction - transferredReduction);
        }
    }

    return roundMoney(
        (levy *
            (365 -
                input.medicareExemptionDays -
                input.medicareHalfExemptionDays / 2)) /
            365,
    );
}

/** MLS rate uses adjusted family income; its charge uses taxable income plus reportable benefits. */
export function planningMedicareSurcharge(
    taxableIncome: number,
    surchargeIncome: number,
    reportableBenefits: number,
    input: Pick<
        TaxPlanningInput,
        | "year"
        | "hasSpouse"
        | "spouseMlsIncome"
        | "dependentChildren"
        | "hospitalCoverDays"
        | "medicareExemptionDays"
    >,
): { rate: number; amount: number } {
    const family = input.hasSpouse || input.dependentChildren > 0;
    const combined = Math.floor(
        surchargeIncome + (input.hasSpouse ? input.spouseMlsIncome : 0),
    );
    const extra = family ? Math.max(0, input.dependentChildren - 1) * 1500 : 0;
    const [base, tier1, tier2] = TAX_PLANNING_RULES[input.year].mls.map(
        (value) => value * (family ? 2 : 1) + extra,
    );
    const rate =
        combined <= base
            ? 0
            : combined <= tier1
              ? 0.01
              : combined <= tier2
                ? 0.0125
                : 0.015;
    // The cover input counts covered days that would otherwise attract MLS, avoiding overlap with exemptions.
    const days = Math.max(
        0,
        365 - input.medicareExemptionDays - input.hospitalCoverDays,
    );
    const exempt = input.hasSpouse && surchargeIncome <= 28_011;

    return {
        rate: exempt ? 0 : rate,
        amount: roundMoney(
            exempt
                ? 0
                : ((taxableIncome + reportableBenefits) * rate * days) / 365,
        ),
    };
}

export interface TaxPlanningEstimate {
    status: "estimated";
    version: string;
    year: TaxYear;
    cashSalary: number;
    cashBonus: number;
    overtime: number;
    cashEarnings: number;
    otherCashIncome: number;
    cashIncome: number;
    assessableIncome: number;
    taxableIncome: number;
    deductions: number;
    standardDeduction: number;
    preTaxPackaging: number;
    salarySacrifice: number;
    personalSuper: number;
    incomeTaxBeforeOffset: number;
    litoApplied: number;
    seniorOffsetApplied: number;
    seniorTransferredBase: number;
    spouseOffsetApplied: number;
    otherOffsetsApplied: number;
    foreignTaxOffsetApplied: number;
    refundableOffsets: number;
    frankingCredits: number;
    incomeTax: number;
    medicareLevy: number;
    medicareSurcharge: number;
    medicareSurchargeRate: number;
    repaymentIncome: number;
    surchargeIncome: number;
    adjustedTaxableIncome: number;
    helpRepayment: number;
    employerSuper: number;
    concessionalContributions: number;
    concessionalCap: number;
    remainingConcessionalCap: number;
    superContributionsTax: number;
    division293: number;
    listo: number;
    coContribution: number;
    netSuper: number;
    annualTaxLiability: number;
    annualTakeHome: number;
    monthlyTakeHome: number;
    weeklyTakeHome: number;
    fortnightlyTakeHome: number;
    effectiveTaxRate: number;
    estimatedRefund: number;
    warnings: string[];
}
export type TaxPlanningResult =
    | TaxPlanningEstimate
    | { status: "unsupported"; reasons: string[] };

function validateInput(input: TaxPlanningInput) {
    for (const [key, value] of Object.entries(input)) {
        if (typeof value === "number")
            boundedNumber(
                value,
                key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`),
            );
    }
    boundedNumber(input.workFraction, "Working percentage", 0, 100);
    boundedNumber(input.employerSuperRate, "Employer super rate", 0, 100);
    boundedNumber(input.weeksPerYear, "Weeks per year", 1, 53);
    boundedNumber(
        input.purchasedLeaveWeeks,
        "Purchased leave weeks",
        0,
        input.weeksPerYear,
    );
    boundedInteger(input.dependentChildren, "Dependent children", 0, 30);
    for (const [label, value] of [
        ["Medicare exemption days", input.medicareExemptionDays],
        ["Half-exemption days", input.medicareHalfExemptionDays],
        ["Hospital cover days", input.hospitalCoverDays],
    ] as const)
        boundedInteger(value, label, 0, 365);
    if (input.medicareExemptionDays + input.medicareHalfExemptionDays > 365)
        throw new RangeError(
            "Medicare exemption days cannot exceed the financial year.",
        );
    if (input.hasSpouse && input.spouseMlsIncome < input.spouseTaxableIncome)
        throw new RangeError(
            "Spouse surcharge income must include at least their taxable income.",
        );
    if (input.overtime.length > 20)
        throw new RangeError("Use at most 20 overtime entries.");
    for (const row of input.overtime) {
        boundedNumber(row.hours, "Overtime hours per week", 0, 168);
        boundedNumber(row.hourlyRate, "Overtime hourly rate");
        boundedNumber(row.weeks, "Overtime weeks", 0, 53);
    }
}

/** Isolates cash from non-cash taxable amounts; all periods are annual averages, not payroll withholding. */
export function estimateTaxPlanning(
    input: TaxPlanningInput,
): TaxPlanningResult {
    validateInput(input);
    categoryIncomeTax(0, input.year, input.category);
    const rules = TAX_PLANNING_RULES[input.year];
    const resident = input.category === "resident";
    const medicareResident =
        resident ||
        (input.category === "working-holiday" && input.workingHolidayResident);
    const rate = input.employerSuperRate / 100;
    const annualSalary =
        ((annualiseIncome(input.salary, input.period, input) *
            input.workFraction) /
            100) *
        (1 - input.purchasedLeaveWeeks / input.weeksPerYear);
    const cap = input.capEmployerSuper
        ? rules.superBase
        : Number.POSITIVE_INFINITY;
    const cashSalary = roundMoney(
        input.salaryIncludesSuper
            ? input.capEmployerSuper
                ? Math.max(annualSalary / (1 + rate), annualSalary - cap * rate)
                : annualSalary / (1 + rate)
            : annualSalary,
    );
    const overtime = input.overtime.reduce(
        (sum, row) => sum + row.hours * row.hourlyRate * row.weeks,
        0,
    );
    const overtimeSuper = input.overtime
        .filter((row) => row.attractsSuper)
        .reduce((sum, row) => sum + row.hours * row.hourlyRate * row.weeks, 0);
    const recurringSuperEarnings =
        cashSalary +
        overtimeSuper +
        (input.allowancesAttractSuper ? input.allowances : 0);
    const bonusCap = Math.max(
        0,
        input.year === "2025-26" && input.bonusPeriod === "annual"
            ? cap / 4 - recurringSuperEarnings / 4
            : cap - recurringSuperEarnings,
    );
    const bonusPeriods: Record<BonusPeriod, number> = {
        annual: 1,
        quarterly: 4,
        monthly: 12,
        fortnightly: input.weeksPerYear / 2,
        weekly: input.weeksPerYear,
    };
    if (!Object.hasOwn(bonusPeriods, input.bonusPeriod))
        throw new RangeError("Choose a supported bonus period.");
    const annualBonus = input.bonus * bonusPeriods[input.bonusPeriod];
    const cashBonus = roundMoney(
        input.bonusIncludesSuper && input.bonusAttractsSuper
            ? input.capEmployerSuper
                ? Math.max(
                      annualBonus / (1 + rate),
                      annualBonus - bonusCap * rate,
                  )
                : annualBonus / (1 + rate)
            : annualBonus,
    );
    const bonusSuperEarnings = input.bonusAttractsSuper ? cashBonus : 0;
    const superEarnings =
        input.year === "2025-26" && input.bonusPeriod === "annual"
            ? Math.min(recurringSuperEarnings / 4, cap / 4) * 3 +
              Math.min(recurringSuperEarnings / 4 + bonusSuperEarnings, cap / 4)
            : Math.min(recurringSuperEarnings + bonusSuperEarnings, cap);
    const employerSuper = superEarnings * rate;
    const salarySacrifice =
        input.salarySacrifice + (input.sacrificeBonus ? cashBonus : 0);
    const preTaxPackaging = input.otherSalarySacrifice + input.leasePreTax;
    const cashEarnings =
        cashSalary +
        cashBonus +
        overtime +
        input.allowances +
        input.otherEmploymentIncome;
    const concessionalContributions =
        employerSuper + salarySacrifice + input.personalDeductibleSuper;
    const concessionalCap = rules.concessionalCap + input.carryForwardCap;
    const reasons: string[] = [];
    if (input.exemptForeignIncome > 0)
        reasons.push(
            "A scenario with exempt foreign employment income needs a separate assessment. That income can change the tax rate on your other income and the Medicare calculation; this estimate does not yet calculate those adjustments.",
        );
    if (
        salarySacrifice + preTaxPackaging >
        cashSalary + cashBonus + overtime + input.allowances
    )
        reasons.push(
            "Pre-tax salary deductions cannot exceed the salary, bonus, overtime and allowances available to package.",
        );
    if (concessionalContributions > concessionalCap + 0.01)
        reasons.push(
            "Concessional super exceeds the entered available cap. Enter eligible carry-forward capacity or reduce contributions; excess contribution assessments are outside this estimate.",
        );
    if (
        !input.hasSpouse &&
        (input.seniorStatus === "couple" ||
            input.seniorStatus === "illness-separated")
    )
        reasons.push("Select a spouse to use a partnered senior offset.");
    if (input.hasSpouse && input.seniorStatus === "single")
        reasons.push(
            "For a spouse present throughout the year, choose the couple or illness-separated senior status.",
        );
    if (
        input.category !== "resident" &&
        (input.frankingCredits > 0 || input.seniorStatus !== "none")
    )
        reasons.push(
            "Franking credits and senior offsets here require Australian resident treatment. Foreign-resident dividend withholding and mixed working holiday income need a separate assessment.",
        );
    if (
        input.category === "foreign-resident" &&
        (input.interest > 0 || input.dividends > 0)
    )
        reasons.push(
            "Foreign-resident interest and dividend withholding depends on the source, franking and tax treaty. These amounts need a separate withholding assessment and cannot be taxed at ordinary foreign-resident rates here.",
        );
    if (
        input.category === "working-holiday" &&
        input.otherEmploymentIncome +
            input.interest +
            input.dividends +
            input.netCapitalGains +
            input.businessIncome +
            input.rentalIncome +
            input.otherTaxableIncome >
            0
    )
        reasons.push(
            "Working holiday rates in this scenario cover working holiday employment income only. Mixed income needs a separate assessment.",
        );
    if (reasons.length) return { status: "unsupported", reasons };

    const netBusiness = Math.max(
        0,
        input.businessIncome - input.businessExpenses,
    );
    const netRent =
        input.rentalIncome -
        input.rentalExpenses -
        input.rentalNonCashDeductions;
    const netFinancialIncome =
        input.interest +
        input.dividends +
        input.frankingCredits -
        input.investmentExpenses;
    const netInvestmentLoss =
        Math.max(0, -netRent) + Math.max(0, -netFinancialIncome);
    const taxableSalary =
        cashEarnings -
        (input.allowancesTaxable ? 0 : input.allowances) -
        salarySacrifice -
        preTaxPackaging;
    const assessableIncome =
        taxableSalary +
        input.interest +
        input.dividends +
        input.frankingCredits +
        input.netCapitalGains +
        netBusiness +
        input.rentalIncome +
        input.otherTaxableIncome;
    const standardDeduction =
        input.useStandardDeduction &&
        input.year === "2026-27" &&
        medicareResident
            ? Math.max(0, Math.min(1000, taxableSalary) - input.workDeductions)
            : 0;
    const deductions =
        input.workDeductions +
        standardDeduction +
        input.otherDeductions +
        input.personalDeductibleSuper +
        input.rentalExpenses +
        input.rentalNonCashDeductions +
        input.investmentExpenses +
        input.businessLossApplied;
    const taxableIncome = Math.floor(
        Math.max(0, roundMoney(assessableIncome - deductions)),
    );
    if (
        input.personalDeductibleSuper >
        Math.max(
            0,
            assessableIncome - deductions + input.personalDeductibleSuper,
        )
    )
        return {
            status: "unsupported",
            reasons: [
                "A personal super deduction cannot create or increase a tax loss. Reduce the deductible contribution.",
            ],
        };
    const reportableSuper = salarySacrifice + input.personalDeductibleSuper;
    const reportableBenefits =
        input.reportableFringeBenefits + input.exemptEmployerFringeBenefits;
    const repaymentIncome = Math.floor(
        taxableIncome +
            reportableSuper +
            reportableBenefits +
            netInvestmentLoss +
            input.exemptForeignIncome,
    );
    const surchargeIncome = Math.floor(
        taxableIncome +
            reportableSuper +
            reportableBenefits +
            netInvestmentLoss +
            (taxableIncome > 0 ? input.exemptForeignIncome : 0),
    );
    const adjustedBenefits =
        input.reportableFringeBenefits +
        input.exemptEmployerFringeBenefits * 0.53;
    const adjustedTaxableIncome = Math.floor(
        taxableIncome +
            reportableSuper +
            adjustedBenefits +
            netInvestmentLoss +
            input.exemptForeignIncome,
    );
    const rebateIncome = Math.floor(
        taxableIncome + reportableSuper + adjustedBenefits + netInvestmentLoss,
    );
    const incomeTaxBeforeOffset = categoryIncomeTax(
        taxableIncome,
        input.year,
        input.category,
    );
    let remainingTax = incomeTaxBeforeOffset;
    const applyOffset = (amount: number) => {
        const applied = Math.min(remainingTax, amount);
        remainingTax -= applied;

        return applied;
    };
    const seniorTransferredBase =
        resident && input.hasSpouse && input.seniorStatus !== "none"
            ? input.calculateSeniorTransfer
                ? seniorTransferBase(rebateIncome, input.year, input)
                : input.transferredSeniorOffset
            : 0;
    const seniorEntitlement = resident
        ? seniorTaxOffset(
              rebateIncome,
              input.year,
              input.seniorStatus,
              input.spouseRebateIncome,
              seniorTransferredBase,
          )
        : 0;
    const seniorOffsetApplied = applyOffset(seniorEntitlement);
    const litoApplied = applyOffset(
        resident ? lowIncomeTaxOffset(taxableIncome) : 0,
    );
    const spouseOffsetApplied = applyOffset(
        resident && input.hasSpouse && input.spouseSuperOffsetEligible
            ? 0.18 *
                  Math.min(
                      input.spouseSuperContribution,
                      Math.max(
                          0,
                          3000 -
                              Math.max(
                                  0,
                                  input.spouseContributionIncome - 37_000,
                              ),
                      ),
                  )
            : 0,
    );
    const otherOffsetsApplied = applyOffset(input.otherNonRefundableOffsets);
    const incomeTax = roundMoney(remainingTax);
    const medicareLevy = medicareResident
        ? planningMedicareLevy(taxableIncome, input, seniorEntitlement > 0)
        : 0;
    const surcharge = medicareResident
        ? planningMedicareSurcharge(
              taxableIncome,
              surchargeIncome,
              reportableBenefits,
              input,
          )
        : { rate: 0, amount: 0 };
    const familyIncome =
        taxableIncome + (input.hasSpouse ? input.spouseTaxableIncome : 0);
    const familyThreshold =
        (seniorEntitlement > 0 ? 61_623 : 47_238) +
        input.dependentChildren * 4338;
    const helpFamilyExemption =
        medicareResident &&
        (input.hasSpouse || input.dependentChildren > 0) &&
        familyIncome < familyThreshold / 0.8;
    const help =
        input.hasHelp && !helpFamilyExemption
            ? roundMoney(
                  helpRepayment(repaymentIncome, input.year, input.helpDebt),
              )
            : 0;
    const division293Income =
        taxableIncome + reportableBenefits + netInvestmentLoss;
    const division293 = roundMoney(
        Math.min(
            concessionalContributions,
            Math.max(
                0,
                division293Income + concessionalContributions - 250_000,
            ),
        ) * 0.15,
    );
    const superContributionsTax = roundMoney(concessionalContributions * 0.15);
    const governmentIncome =
        assessableIncome + reportableBenefits + salarySacrifice;
    const listo =
        input.governmentSuperEligible &&
        adjustedTaxableIncome <= 37_000 &&
        concessionalContributions > 0
            ? Math.max(10, Math.min(500, superContributionsTax))
            : 0;
    const coContributionMaximum = Math.max(
        0,
        500 - Math.max(0, governmentIncome - rules.coContributionLower) / 30,
    );
    const coContributionAmount = Math.min(
        input.afterTaxSuper / 2,
        coContributionMaximum,
    );
    const coContribution =
        input.coContributionEligible && coContributionAmount > 0
            ? Math.max(
                  20,
                  // ATO payments round up to 5 cents; ignore floating-point noise at exact boundaries.
                  Math.ceil(coContributionAmount * 20 - 1e-9) / 20,
              )
            : 0;
    const refundableOffsets =
        input.frankingCredits + input.otherRefundableOffsets;
    const foreignTaxOffsetApplied = Math.min(
        input.foreignTaxOffset,
        incomeTax + medicareLevy + surcharge.amount,
    );
    const annualTaxLiability = roundMoney(
        incomeTax +
            medicareLevy +
            surcharge.amount +
            help -
            foreignTaxOffsetApplied -
            refundableOffsets,
    );
    // Capital gains and franking credits are tax amounts, not additional cash receipts.
    const otherCashIncome =
        input.interest +
        input.dividends +
        input.businessIncome -
        input.businessExpenses +
        input.rentalIncome -
        input.rentalExpenses +
        input.otherTaxableIncome -
        input.investmentExpenses;
    const cashIncome = cashEarnings + otherCashIncome;
    const personalSuper =
        input.personalDeductibleSuper +
        input.afterTaxSuper +
        input.spouseSuperContribution;
    const annualTakeHome = roundMoney(
        cashIncome -
            salarySacrifice -
            preTaxPackaging -
            input.leasePostTax -
            personalSuper -
            annualTaxLiability,
    );
    const warnings: string[] = [];
    if (seniorTransferredBase > 0)
        warnings.push(
            `The senior offset includes a transferred spouse base of $${seniorTransferredBase.toFixed(2)} and a recalculated phase-out threshold.`,
        );
    if (input.hasHelp && helpFamilyExemption && repaymentIncome > 67_000)
        warnings.push(
            "The low family-income Medicare reduction removes the compulsory study-loan repayment in this estimate.",
        );
    if (input.year === "2026-27")
        warnings.push(
            "Medicare low-income thresholds use current enacted law; later legislation may revise 2026–27 thresholds.",
        );
    if (
        input.year === "2025-26" &&
        input.capEmployerSuper &&
        cashBonus > 0 &&
        input.bonusPeriod === "annual"
    )
        warnings.push(
            "2025–26 super assumes regular earnings are spread across four quarters and the entire bonus is paid in one quarter.",
        );
    if (
        input.year === "2025-26" &&
        input.capEmployerSuper &&
        cashBonus > 0 &&
        input.bonusPeriod !== "annual"
    )
        warnings.push(
            "Regular bonuses and earnings are spread evenly across all four quarters for the 2025–26 super cap. Actual quarterly timing can change employer super.",
        );
    if (input.afterTaxSuper > rules.nonConcessionalCap)
        warnings.push(
            "After-tax super exceeds the standard annual cap. Bring-forward eligibility and excess non-concessional contributions are not assessed.",
        );
    if (input.businessIncome < input.businessExpenses)
        warnings.push(
            "Business expenses exceed income. The loss is not deducted from other income unless you enter an allowable business loss separately.",
        );
    if (input.businessIncome > 0)
        warnings.push(
            "Small business income tax offsets and GST are not calculated. Enter income and expenses excluding GST and any verified offset separately.",
        );
    if (input.employerSuperRate > 12)
        warnings.push(
            "Additional employer super is treated as a compulsory employer contribution. Include any reportable voluntary employer amount in salary sacrifice instead.",
        );
    if (division293 > 0)
        warnings.push(
            "Division 293 is shown as a separate super tax and assumed paid from super, not deducted again from take-home cash.",
        );
    if (input.leasePreTax + input.leasePostTax > 0)
        warnings.push(
            "Lease inputs use your provider's quoted before/after-tax deductions. Include the reportable benefit from the relevant April–March FBT year, including exempt electric cars.",
        );

    return {
        status: "estimated",
        version: TAX_PLANNING_VERSION,
        year: input.year,
        cashSalary: roundMoney(cashSalary),
        cashBonus: roundMoney(cashBonus),
        overtime: roundMoney(overtime),
        cashEarnings: roundMoney(cashEarnings),
        otherCashIncome: roundMoney(otherCashIncome),
        cashIncome: roundMoney(cashIncome),
        assessableIncome: roundMoney(assessableIncome),
        taxableIncome,
        deductions: roundMoney(deductions),
        standardDeduction: roundMoney(standardDeduction),
        preTaxPackaging: roundMoney(preTaxPackaging),
        salarySacrifice: roundMoney(salarySacrifice),
        personalSuper: roundMoney(personalSuper),
        incomeTaxBeforeOffset: roundMoney(incomeTaxBeforeOffset),
        litoApplied: roundMoney(litoApplied),
        seniorOffsetApplied: roundMoney(seniorOffsetApplied),
        seniorTransferredBase,
        spouseOffsetApplied: roundMoney(spouseOffsetApplied),
        otherOffsetsApplied: roundMoney(otherOffsetsApplied),
        foreignTaxOffsetApplied: roundMoney(foreignTaxOffsetApplied),
        refundableOffsets: roundMoney(refundableOffsets),
        frankingCredits: input.frankingCredits,
        incomeTax,
        medicareLevy,
        medicareSurcharge: surcharge.amount,
        medicareSurchargeRate: surcharge.rate,
        repaymentIncome,
        surchargeIncome,
        adjustedTaxableIncome,
        helpRepayment: help,
        employerSuper: roundMoney(employerSuper),
        concessionalContributions: roundMoney(concessionalContributions),
        concessionalCap,
        remainingConcessionalCap: roundMoney(
            Math.max(0, concessionalCap - concessionalContributions),
        ),
        superContributionsTax,
        division293,
        listo: roundMoney(listo),
        coContribution: roundMoney(coContribution),
        netSuper: roundMoney(
            concessionalContributions +
                input.afterTaxSuper -
                superContributionsTax -
                division293 +
                listo +
                coContribution,
        ),
        annualTaxLiability,
        annualTakeHome,
        monthlyTakeHome: roundMoney(annualTakeHome / 12),
        weeklyTakeHome: roundMoney(annualTakeHome / input.weeksPerYear),
        fortnightlyTakeHome: roundMoney(
            annualTakeHome / (input.weeksPerYear / 2),
        ),
        effectiveTaxRate:
            taxableIncome > 0
                ? roundMoney(
                      ((incomeTax +
                          medicareLevy +
                          surcharge.amount -
                          foreignTaxOffsetApplied -
                          refundableOffsets) /
                          taxableIncome) *
                          100,
                  )
                : 0,
        estimatedRefund: roundMoney(input.annualTaxPaid - annualTaxLiability),
        warnings,
    };
}
