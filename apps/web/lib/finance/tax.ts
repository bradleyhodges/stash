import { boundedNumber } from "./validation";

export type TaxYear = "2025-26" | "2026-27";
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

const TAX_YEAR_RULES: Record<
    TaxYear,
    {
        firstRate: number;
        helpMinimum: number;
        helpSecond: number;
    }
> = {
    "2025-26": {
        firstRate: 0.16,
        helpMinimum: 67_000,
        helpSecond: 125_000,
    },
    "2026-27": {
        firstRate: 0.15,
        helpMinimum: 69_528,
        helpSecond: 129_717,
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
