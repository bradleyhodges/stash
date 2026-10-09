import { boundedNumber, roundMoney } from "./validation";

export type TaxYear = "2025-26" | "2026-27";
export const TAX_RULES_VERSION = "AU-resident-salary-2026-10-09.1";
export const TAX_SOURCES = [
    {
        title: "Resident income tax rates",
        url: "https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents",
    },
    {
        title: "Low income tax offset",
        url: "https://www.ato.gov.au/law/view/document?docid=PAC%2F19970038%2F61-115",
    },
    {
        title: "Medicare thresholds enacted for 2025–26 and later",
        url: "https://www.legislation.gov.au/C2026A00058/asmade/2026-06-30/text/original/pdf",
    },
    {
        title: "HELP repayment rates",
        url: "https://www.ato.gov.au/tax-rates-and-codes/study-and-training-support-loans-rates-and-repayment-thresholds",
    },
    {
        title: "2026–27 HELP threshold notice",
        url: "https://www.legislation.gov.au/C2026G00249/asmade/2026-04-20/text/original/epub/OEBPS/document_1/document_1.html",
    },
    {
        title: "Super guarantee",
        url: "https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee",
    },
] as const;

export const TAX_YEAR_RULES: Record<
    TaxYear,
    {
        firstRate: number;
        helpMinimum: number;
        helpSecond: number;
        concessionalCap: number;
    }
> = {
    "2025-26": {
        firstRate: 0.16,
        helpMinimum: 67_000,
        helpSecond: 125_000,
        concessionalCap: 30_000,
    },
    "2026-27": {
        firstRate: 0.15,
        helpMinimum: 69_528,
        helpSecond: 129_717,
        concessionalCap: 32_500,
    },
};

function yearRules(year: TaxYear) {
    if (!Object.hasOwn(TAX_YEAR_RULES, year))
        throw new RangeError("Only 2025–26 and 2026–27 are supported.");
    return TAX_YEAR_RULES[year];
}

/** Annual resident ordinary income tax, before offsets and levies; whole-dollar taxable income. */
export function residentIncomeTax(income: number, year: TaxYear): number {
    boundedNumber(income, "Taxable income");
    const rules = yearRules(year);
    const taxable = Math.floor(income);
    return (
        Math.max(0, Math.min(taxable, 45_000) - 18_200) * rules.firstRate +
        Math.max(0, Math.min(taxable, 135_000) - 45_000) * 0.3 +
        Math.max(0, Math.min(taxable, 190_000) - 135_000) * 0.37 +
        Math.max(0, taxable - 190_000) * 0.45
    );
}

/** Non-refundable LITO entitlement; the salary calculation caps the applied offset at income tax. */
export function lowIncomeTaxOffset(income: number): number {
    boundedNumber(income, "Taxable income");
    const taxable = Math.floor(income);
    if (taxable <= 37_500) return 700;
    if (taxable <= 45_000) return 700 - (taxable - 37_500) * 0.05;
    return Math.max(0, 325 - (taxable - 45_000) * 0.015);
}

/** Single, no dependants, no SAPTO/exemption. Current enacted thresholds apply to both supported years. */
export function singleMedicareLevy(income: number, year: TaxYear): number {
    yearRules(year);
    boundedNumber(income, "Taxable income");
    const taxable = Math.floor(income);
    if (taxable <= 28_011) return 0;
    if (taxable <= 35_013)
        return Math.min(taxable * 0.02, (taxable - 28_011) * 0.1);
    return taxable * 0.02;
}

/** Marginal HELP system, capped at 10% of repayment income and outstanding repayable debt. */
export function helpRepayment(
    income: number,
    year: TaxYear,
    repayableDebt: number,
): number {
    boundedNumber(income, "HELP repayment income");
    boundedNumber(repayableDebt, "Repayable HELP debt");
    const { helpMinimum, helpSecond } = yearRules(year);
    const repaymentIncome = Math.floor(income);
    const marginal =
        Math.max(0, Math.min(repaymentIncome, helpSecond) - helpMinimum) *
            0.15 +
        Math.max(0, repaymentIncome - helpSecond) * 0.17;
    return Math.min(marginal, repaymentIncome * 0.1, repayableDebt);
}

export interface SalaryScenario {
    year: TaxYear;
    salary: number;
    bonus: number;
    salaryIncludesSuper: boolean;
    /** Cash bonus is outside the entered salary package; employer super is added if true. */
    bonusIsOrdinaryEarnings: boolean;
    salarySacrifice: number;
    hasHelp: boolean;
    repayableHelpDebt: number;
    /** Explicit confirmation of the supported full-year, adult single resident assumptions. */
    supportedProfileConfirmed: boolean;
    /** Appropriate hospital cover for all of the year; required because MLS is outside this model. */
    hospitalCoverFullYear: boolean;
}
export interface SalaryEstimate {
    status: "estimated";
    year: TaxYear;
    version: string;
    cashEarnings: number;
    taxableIncome: number;
    incomeTaxBeforeOffset: number;
    litoApplied: number;
    incomeTax: number;
    medicareLevy: number;
    helpRepayment: number;
    repaymentIncome: number;
    employerSuper: number;
    salarySacrifice: number;
    totalWithheldEstimate: number;
    annualTakeHome: number;
    monthlyTakeHome: number;
}
export type SalaryResult =
    | SalaryEstimate
    | { status: "unsupported"; reasons: string[] };

/** Bounded annual liability estimate, not PAYG payroll withholding or a tax return calculation. */
export function estimateResidentSalary(input: SalaryScenario): SalaryResult {
    const rules = yearRules(input.year);
    for (const [label, amount] of [
        ["Salary", input.salary],
        ["Bonus", input.bonus],
        ["Salary sacrifice", input.salarySacrifice],
        ["HELP debt", input.repayableHelpDebt],
    ] as const)
        boundedNumber(amount, label);
    const cashSalary = roundMoney(
        input.salaryIncludesSuper ? input.salary / 1.12 : input.salary,
    );
    const cashEarnings = roundMoney(cashSalary + input.bonus);
    const ordinaryEarnings =
        cashSalary + (input.bonusIsOrdinaryEarnings ? input.bonus : 0);
    const employerSuper = ordinaryEarnings * 0.12;
    const reasons: string[] = [];
    if (!input.supportedProfileConfirmed)
        reasons.push(
            "Confirm the supported resident salary assumptions before using an estimate.",
        );
    if (!input.hospitalCoverFullYear)
        reasons.push(
            "This calculator requires appropriate private hospital cover for the full year; Medicare levy surcharge is unsupported.",
        );
    if (cashEarnings > 200_000)
        reasons.push(
            "Cash salary and bonus above $200,000 are outside this estimate's super and tax scope.",
        );
    if (input.salarySacrifice > cashEarnings)
        reasons.push("Salary sacrifice cannot exceed cash earnings.");
    if (employerSuper + input.salarySacrifice > rules.concessionalCap + 1e-8)
        reasons.push(
            "Employer super plus salary sacrifice exceeds the year's standard concessional contribution cap. Carry-forward and excess contributions are unsupported.",
        );
    // A lump bonus in one quarter can hit the 2025–26 SG quarterly maximum even below the annual salary bound.
    if (
        input.year === "2025-26" &&
        cashSalary / 4 + (input.bonusIsOrdinaryEarnings ? input.bonus : 0) >
            62_500
    )
        reasons.push(
            "A single-quarter bonus could exceed the 2025–26 super guarantee earnings base; quarterly allocation is unsupported.",
        );
    if (reasons.length) return { status: "unsupported", reasons };
    const taxableIncome = Math.floor(cashEarnings - input.salarySacrifice);
    const incomeTaxBeforeOffset = residentIncomeTax(taxableIncome, input.year);
    const litoApplied = Math.min(
        incomeTaxBeforeOffset,
        lowIncomeTaxOffset(taxableIncome),
    );
    const incomeTax = roundMoney(incomeTaxBeforeOffset - litoApplied);
    const medicareLevy = roundMoney(
        singleMedicareLevy(taxableIncome, input.year),
    );
    // Salary-sacrificed super is added back to HELP repayment income, so it cannot lower HELP repayments.
    const repaymentIncome = Math.floor(cashEarnings);
    const help = input.hasHelp
        ? roundMoney(
              helpRepayment(
                  repaymentIncome,
                  input.year,
                  input.repayableHelpDebt,
              ),
          )
        : 0;
    const totalWithheldEstimate = roundMoney(incomeTax + medicareLevy + help);
    const annualTakeHome = roundMoney(
        cashEarnings - input.salarySacrifice - totalWithheldEstimate,
    );
    return {
        status: "estimated",
        year: input.year,
        version: TAX_RULES_VERSION,
        cashEarnings: roundMoney(cashEarnings),
        taxableIncome,
        incomeTaxBeforeOffset: roundMoney(incomeTaxBeforeOffset),
        litoApplied: roundMoney(litoApplied),
        incomeTax,
        medicareLevy,
        helpRepayment: help,
        repaymentIncome,
        employerSuper: roundMoney(employerSuper),
        salarySacrifice: input.salarySacrifice,
        totalWithheldEstimate,
        annualTakeHome,
        monthlyTakeHome: roundMoney(annualTakeHome / 12),
    };
}
