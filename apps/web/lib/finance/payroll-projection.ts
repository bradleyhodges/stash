import {
    estimatePayroll,
    type PayrollInput,
    type PayrollPeriod,
    payrollDate,
    payrollYearDates,
} from "./payroll";
import { boundedNumber, roundMoney } from "./validation";

export interface PayrollProjectionInput {
    payroll: PayrollInput;
    asOfDate: string;
    nextPayDate: string;
    actualGross: number;
    actualWithheld: number;
    actualPostTaxDeductions: number;
    futurePostTaxDeduction: number;
}

/** Future civil pay dates, anchored to the entered day for month-end schedules. */
export function remainingPayDates(
    asOfDate: string,
    nextPayDate: string,
    endDate: string,
    period: PayrollPeriod,
): string[] {
    const asOf = payrollDate(asOfDate);
    const anchor = payrollDate(nextPayDate);
    const end = payrollDate(endDate);
    if (anchor <= asOf)
        throw new RangeError(
            "Next pay date must be after the year-to-date date.",
        );
    if (asOf > end)
        throw new RangeError(
            "Year-to-date date must not be after the financial year.",
        );
    const dates: string[] = [];
    for (let index = 0; index < 54; index++) {
        let date: Date;
        if (period === "weekly" || period === "fortnightly") {
            date = new Date(
                anchor.getTime() +
                    index * (period === "weekly" ? 7 : 14) * 86400000,
            );
        } else if (period === "monthly" || period === "quarterly") {
            const month =
                anchor.getUTCMonth() + index * (period === "monthly" ? 1 : 3);
            const lastDay = new Date(
                Date.UTC(anchor.getUTCFullYear(), month + 1, 0),
            ).getUTCDate();
            date = new Date(
                Date.UTC(
                    anchor.getUTCFullYear(),
                    month,
                    Math.min(anchor.getUTCDate(), lastDay),
                ),
            );
        } else throw new RangeError("Choose a supported pay frequency.");
        if (date > end) return dates;
        dates.push(date.toISOString().slice(0, 10));
    }
    throw new RangeError(
        "Projection must cover no more than one financial year.",
    );
}

/** Uses supplied actual totals only; each future payment is explicitly a forecast. */
export function projectPayrollYear(input: PayrollProjectionInput) {
    const { start, end } = payrollYearDates(input.payroll.year);
    payrollDate(input.asOfDate);
    if (input.asOfDate < start || input.asOfDate > end)
        throw new RangeError(
            "Year-to-date date must fall in the selected financial year.",
        );
    for (const [value, label] of [
        [input.actualGross, "Actual taxable pay"],
        [input.actualWithheld, "Actual tax withheld"],
        [input.actualPostTaxDeductions, "Actual post-tax deductions"],
        [input.futurePostTaxDeduction, "Future post-tax deduction"],
    ] as const)
        boundedNumber(value, label);
    if (
        input.actualWithheld + input.actualPostTaxDeductions >
        input.actualGross
    )
        throw new RangeError(
            "Actual withholding and post-tax deductions exceed actual taxable pay.",
        );
    const dates = remainingPayDates(
        input.asOfDate,
        input.nextPayDate,
        end,
        input.payroll.period,
    );
    // Use future rules for future pay, while still validating an empty schedule's draft.
    estimatePayroll({
        ...input.payroll,
        paymentDate: dates[0] ?? input.asOfDate,
        whmPriorYearToDatePay: input.actualGross,
    });
    let futureWithheld = 0;
    let futureGross = 0;
    for (const paymentDate of dates) {
        const estimate = estimatePayroll({
            ...input.payroll,
            paymentDate,
            whmPriorYearToDatePay: input.actualGross + futureGross,
        });
        if (input.futurePostTaxDeduction > estimate.netPay)
            throw new RangeError(
                "Post-tax deductions exceed a future net payment.",
            );
        futureWithheld += estimate.totalWithheld;
        futureGross += roundMoney(input.payroll.grossPay);
    }
    const projectedGross = roundMoney(input.actualGross + futureGross);
    const projectedWithheld = roundMoney(input.actualWithheld + futureWithheld);
    const projectedPostTaxDeductions = roundMoney(
        input.actualPostTaxDeductions +
            dates.length * input.futurePostTaxDeduction,
    );

    return {
        payDates: dates,
        remainingPays: dates.length,
        futureGross: roundMoney(futureGross),
        futureWithheld: roundMoney(futureWithheld),
        projectedGross,
        projectedWithheld,
        projectedPostTaxDeductions,
        projectedNet: roundMoney(
            projectedGross - projectedWithheld - projectedPostTaxDeductions,
        ),
    };
}
