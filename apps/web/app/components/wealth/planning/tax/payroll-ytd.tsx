import type { JSX } from "react";
import { useState } from "react";
import { type PayrollInput, payrollYearDates } from "@/lib/finance/payroll";
import { projectPayrollYear } from "@/lib/finance/payroll-projection";
import { money } from "@/lib/wealth/format";
import { Field } from "../../forms/field";
import { FormGrid } from "../../forms/form-layout";
import { Metrics } from "../../shared/metrics";
import { Notice } from "../../shared/notice";
import { PlanningNumber } from "../fields/number";
import { scenarioResult } from "../scenario-result";

/**
 * Combines actual year-to-date payroll with future payments to project the end of the
 * financial year.
 *
 * @param props - The payroll settings used to estimate the remaining payments.
 */
export const PayrollYearToDate = ({
    payroll,
}: {
    payroll: PayrollInput;
}): JSX.Element => {
    const { start, end } = payrollYearDates(payroll.year);
    // The date of the actuals belongs to this draft. The payroll date only supplies its starting value.
    // react-doctor-disable-next-line no-derived-useState
    const [asOfDate, setAsOfDate] = useState(payroll.paymentDate);
    const [nextPayDate, setNextPayDate] = useState("");
    const [actualGross, setActualGross] = useState(Number.NaN);
    const [actualWithheld, setActualWithheld] = useState(Number.NaN);
    const [actualPostTaxDeductions, setActualPostTaxDeductions] = useState(0);
    const [futurePostTaxDeduction, setFuturePostTaxDeduction] = useState(0);

    // Require the user to enter both actual totals before projecting the remaining payments
    const ready =
        nextPayDate !== "" &&
        Number.isFinite(actualGross) &&
        Number.isFinite(actualWithheld);
    const projection = ready
        ? scenarioResult(() =>
              projectPayrollYear({
                  payroll,
                  asOfDate,
                  nextPayDate,
                  actualGross,
                  actualWithheld,
                  actualPostTaxDeductions,
                  futurePostTaxDeduction,
              }),
          )
        : null;

    return (
        <div className="space-y-5">
            <p className="text-sm text-kumo-subtle">
                Enter actual totals from this employer's payslip. Remaining
                paydays use the taxable pay, frequency and declarations in the
                payroll tool above, through 30 June. Past payments are never
                inferred.
            </p>

            <FormGrid>
                <Field
                    label="Year-to-date figures through"
                    required
                    type="date"
                    min={start}
                    max={end}
                    value={asOfDate}
                    onValueChange={setAsOfDate}
                />

                <Field
                    label="Next expected pay date"
                    required
                    type="date"
                    value={nextPayDate}
                    onValueChange={setNextPayDate}
                />

                <PlanningNumber
                    label="Actual taxable pay to date (AUD)"
                    required
                    value={actualGross}
                    onValueChange={setActualGross}
                />

                <PlanningNumber
                    label="Actual tax withheld to date (AUD)"
                    required
                    value={actualWithheld}
                    onValueChange={setActualWithheld}
                    help="Include ordinary PAYG, study-loan and extra withholding shown on the payslip."
                />

                <PlanningNumber
                    label="Actual post-tax deductions to date (AUD)"
                    required
                    value={actualPostTaxDeductions}
                    onValueChange={setActualPostTaxDeductions}
                />

                <PlanningNumber
                    label="Post-tax deductions each future pay (AUD)"
                    required
                    value={futurePostTaxDeduction}
                    onValueChange={setFuturePostTaxDeduction}
                />
            </FormGrid>

            {!ready && (
                <p className="text-sm text-kumo-subtle">
                    Enter a next pay date and both actual year-to-date totals to
                    see the projection. Enter zero only when the actual total is
                    zero.
                </p>
            )}

            {projection?.error && (
                <Notice role="alert">{projection.error}</Notice>
            )}

            {projection?.result && (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Remaining forecast pays",
                                value: String(projection.result.remainingPays),
                                detail: `Through ${end}`,
                            },
                            {
                                label: "Projected taxable pay",
                                value: money(projection.result.projectedGross),
                            },
                            {
                                label: "Projected tax withheld",
                                value: money(
                                    projection.result.projectedWithheld,
                                ),
                            },
                            {
                                label: "Projected cash paid",
                                value: money(projection.result.projectedNet),
                                detail: "After withholding and entered post-tax deductions",
                            },
                        ]}
                    />

                    <p className="text-sm text-kumo-subtle">
                        This is a cash and withholding projection for one
                        employer. It does not recalculate your annual tax
                        assessment or predict a refund. Monthly paydays keep the
                        entered day of the month, shortened to month end where
                        needed. Public holidays, pay rises and irregular bonuses
                        need updated inputs.
                    </p>
                </>
            )}
        </div>
    );
};
