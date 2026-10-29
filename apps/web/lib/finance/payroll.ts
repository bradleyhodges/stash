import {
    EARLY_2025_STUDY_LOAN,
    PAYROLL_SCALES,
    type PayrollScale,
    SENIOR_PAYROLL_SCALES,
    STUDY_LOAN_SCALES,
} from "./payroll-rates";
import type { TaxYear } from "./tax";
import type { SeniorStatus, TaxCategory } from "./tax-planning";
import { boundedInteger, boundedNumber, roundMoney } from "./validation";

export type PayrollPeriod = "weekly" | "fortnightly" | "monthly" | "quarterly";
export const PAYROLL_PERIODS: Record<PayrollPeriod, number> = {
    weekly: 52,
    fortnightly: 26,
    monthly: 12,
    quarterly: 4,
};

export interface PayrollInput {
    year: TaxYear;
    paymentDate: string;
    period: PayrollPeriod;
    /** One employer's regular taxable cash pay after pre-tax payroll deductions. */
    grossPay: number;
    category: TaxCategory;
    claimTaxFreeThreshold: boolean;
    /** Includes a valid TFN exemption or an application still within the permitted period. */
    hasTaxFileNumber: boolean;
    medicareExemption: "none" | "half" | "full";
    seniorStatus: SeniorStatus;
    declaredAnnualTaxOffset: number;
    medicareVariationClaimed: boolean;
    dependentChildren: number;
    hasStudyLoan: boolean;
    studyLoanFamilyExemption: boolean;
    extraWithholding: number;
    whmRegisteredEmployer: boolean;
    whmPriorYearToDatePay: number;
}

export interface PayrollEstimate {
    incomeTaxWithheld: number;
    studyLoanWithheld: number;
    extraWithholding: number;
    totalWithheld: number;
    netPay: number;
    medicareAdjustment: number;
    taxOffset: number;
    schedule: string;
}

export const INITIAL_PAYROLL_INPUT: Omit<
    PayrollInput,
    "year" | "paymentDate" | "grossPay" | "category"
> = {
    period: "fortnightly",
    claimTaxFreeThreshold: true,
    hasTaxFileNumber: true,
    medicareExemption: "none",
    seniorStatus: "none",
    declaredAnnualTaxOffset: 0,
    medicareVariationClaimed: false,
    dependentChildren: 0,
    hasStudyLoan: false,
    studyLoanFamilyExemption: false,
    extraWithholding: 0,
    whmRegisteredEmployer: true,
    whmPriorYearToDatePay: 0,
};

/** Strict civil date parsing avoids local timezone and daylight-saving shifts. */
export function payrollDate(value: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new RangeError("Enter a valid date.");
    const date = new Date(`${value}T00:00:00.000Z`);
    if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value
    )
        throw new RangeError("Enter a valid date.");

    return date;
}

export function payrollYearDates(year: TaxYear) {
    if (year !== "2025-26" && year !== "2026-27")
        throw new RangeError("Choose a supported financial year.");
    const start = Number(year.slice(0, 4));

    return { start: `${start}-07-01`, end: `${start + 1}-06-30` };
}

function weeklyEarnings(gross: number, period: PayrollPeriod) {
    // ATO explicitly corrects amounts ending in 33 cents before monthly conversion.
    const adjusted =
        period === "monthly" && Math.round(gross * 100) % 100 === 33
            ? gross + 0.01
            : gross;

    return Math.floor((adjusted * PAYROLL_PERIODS[period]) / 52) + 0.99;
}

function periodAmount(weekly: number, period: PayrollPeriod) {
    return Math.round((Math.round(weekly) * 52) / PAYROLL_PERIODS[period]);
}

function bandAmount(x: number, bands: PayrollScale) {
    const band = bands.find(([upper]) => upper === null || x < upper);
    if (!band)
        throw new RangeError("No payroll rate is available for this income.");

    return Math.max(0, x * band[1] - band[2]);
}

function medicareAdjustment(input: PayrollInput, x: number): number {
    if (
        !input.medicareVariationClaimed ||
        input.category !== "resident" ||
        !input.claimTaxFreeThreshold ||
        input.medicareExemption === "full"
    )
        return 0;
    const senior = input.seniorStatus !== "none";
    const current = input.year === "2026-27";
    const half = input.medicareExemption === "half";
    const family = senior ? (current ? 61623 : 57198) : current ? 47238 : 43846;
    const child = current ? 4338 : 4027;
    const lower = senior
        ? half
            ? current
                ? 1185
                : 1099
            : current
              ? 851
              : 790
        : half
          ? current
              ? 908
              : 843
          : current
            ? 538
            : 500;
    const upper = senior
        ? half
            ? current
                ? 1481
                : 1374
            : current
              ? 1064
              : 987
        : half
          ? current
              ? 1135
              : 1053
          : current
            ? 673
            : 625;
    const factor = senior
        ? half
            ? current
                ? 1185.06
                : 1099.96
            : current
              ? 851.31
              : 790.17
        : half
          ? current
              ? 908.42
              : 843.19
          : current
            ? 538.67
            : 500;
    const weeklyFamily = roundMoney(
        (family + child * input.dependentChildren) / 52,
    );
    const shadeOut = Math.floor((weeklyFamily * 0.1) / 0.08);
    if (x < lower || x >= shadeOut) return 0;
    const levy = half ? 0.01 : 0.02;
    const adjustment =
        x < upper
            ? (x - factor) * (half ? 0.05 : 0.1)
            : x < weeklyFamily
              ? x * levy
              : weeklyFamily * levy - (x - weeklyFamily) * (half ? 0.04 : 0.08);

    return periodAmount(Math.max(0, adjustment), input.period);
}

/** ATO regular-pay schedules, including the 24 September 2025 STSL change. */
export function estimatePayroll(input: PayrollInput): PayrollEstimate {
    const { start, end } = payrollYearDates(input.year);
    payrollDate(input.paymentDate);
    if (input.paymentDate < start || input.paymentDate > end)
        throw new RangeError(
            "Payment date must fall in the selected financial year.",
        );
    if (!Object.hasOwn(PAYROLL_PERIODS, input.period))
        throw new RangeError("Choose a supported pay frequency.");
    if (
        !["resident", "foreign-resident", "working-holiday"].includes(
            input.category,
        )
    )
        throw new RangeError("Choose a supported tax category.");
    if (
        !["none", "half", "full"].includes(input.medicareExemption) ||
        !["none", "single", "couple", "illness-separated"].includes(
            input.seniorStatus,
        )
    )
        throw new RangeError("Choose a supported payroll declaration.");
    const gross = roundMoney(boundedNumber(input.grossPay, "Taxable pay"));
    boundedNumber(input.extraWithholding, "Extra withholding");
    const result: PayrollEstimate = {
        incomeTaxWithheld: 0,
        studyLoanWithheld: 0,
        extraWithholding: roundMoney(input.extraWithholding),
        totalWithheld: 0,
        netPay: 0,
        medicareAdjustment: 0,
        taxOffset: 0,
        schedule: "",
    };
    const whm = input.category === "working-holiday";
    const foreign =
        input.category === "foreign-resident" ||
        (whm && !input.whmRegisteredEmployer);
    if (!input.hasTaxFileNumber) {
        result.incomeTaxWithheld = Math.floor(
            Math.floor(gross) * (input.category === "resident" ? 0.47 : 0.45),
        );
        result.schedule = "Schedule 1, no TFN declaration";
    } else if (whm && input.whmRegisteredEmployer) {
        const prior = boundedNumber(
            input.whmPriorYearToDatePay,
            "Working holiday year-to-date pay",
        );
        const rate =
            prior < 45001
                ? 0.15
                : prior < 135001
                  ? 0.3
                  : prior < 190001
                    ? 0.37
                    : 0.45;
        // Schedule 15 uses the earnings accumulated BEFORE this payment, not split bands.
        const amount = Math.floor(gross) * rate;
        result.incomeTaxWithheld =
            rate === 0.45 ? Math.floor(amount) : Math.round(amount);
        result.schedule = "Schedule 15, registered working holiday employer";
    } else {
        const x = weeklyEarnings(gross, input.period);
        const senior =
            !foreign &&
            input.claimTaxFreeThreshold &&
            input.seniorStatus !== "none";
        const scale = foreign
            ? 3
            : !input.claimTaxFreeThreshold
              ? 1
              : input.medicareExemption === "full"
                ? 5
                : input.medicareExemption === "half"
                  ? 6
                  : 2;
        const seniorScale =
            (input.seniorStatus === "single"
                ? 1
                : input.seniorStatus === "illness-separated"
                  ? 2
                  : 3) +
            (input.medicareExemption === "full"
                ? 3
                : input.medicareExemption === "half"
                  ? 6
                  : 0);
        const bands = senior
            ? SENIOR_PAYROLL_SCALES[input.year][seniorScale]
            : PAYROLL_SCALES[input.year][scale];
        if (!bands)
            throw new RangeError(
                "No payroll rate is available for this declaration.",
            );
        result.schedule = senior
            ? `Schedule 9, scale ${seniorScale}`
            : `Schedule 1, scale ${scale}`;
        if (
            !foreign &&
            input.claimTaxFreeThreshold &&
            input.medicareVariationClaimed &&
            input.medicareExemption !== "full"
        )
            boundedInteger(
                input.dependentChildren,
                "Dependent children",
                0,
                30,
            );
        result.medicareAdjustment = medicareAdjustment(input, x);
        if (!foreign && input.claimTaxFreeThreshold) {
            boundedNumber(
                input.declaredAnnualTaxOffset,
                "Declared tax offsets",
            );
            const offsetFactor = {
                weekly: 0.019,
                fortnightly: 0.038,
                monthly: 0.083,
                quarterly: 0.25,
            }[input.period];
            result.taxOffset = Math.round(
                input.declaredAnnualTaxOffset * offsetFactor,
            );
        }
        result.incomeTaxWithheld = Math.max(
            0,
            periodAmount(bandAmount(x, bands), input.period) -
                result.medicareAdjustment -
                result.taxOffset,
        );
        if (
            input.hasStudyLoan &&
            !whm &&
            !(input.category === "resident" && input.studyLoanFamilyExemption)
        ) {
            const noThreshold = !foreign && !input.claimTaxFreeThreshold;
            const loanBands: PayrollScale =
                input.paymentDate < "2025-09-24"
                    ? EARLY_2025_STUDY_LOAN.map(([upper, a, b]) => [
                          upper === null
                              ? null
                              : upper - (noThreshold ? 350 : 0),
                          a,
                          b,
                      ])
                    : STUDY_LOAN_SCALES[input.year][
                          noThreshold ? "noThreshold" : "threshold"
                      ];
            result.studyLoanWithheld = periodAmount(
                bandAmount(x, loanBands),
                input.period,
            );
        }
    }
    result.totalWithheld = roundMoney(
        result.incomeTaxWithheld +
            result.studyLoanWithheld +
            result.extraWithholding,
    );
    if (result.totalWithheld > gross)
        throw new RangeError(
            "Total withholding exceeds this payment. Reduce the extra withholding amount.",
        );
    result.netPay = roundMoney(gross - result.totalWithheld);

    return result;
}
