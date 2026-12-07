import { Button } from "@repo/design-system/components/button";
import type { JSX } from "react";
import { useState } from "react";
import { PAYROLL_PERIODS, type PayrollPeriod } from "@/lib/finance/payroll";
import type { TaxPlanningInput } from "@/lib/finance/tax-planning";
import { solveTargetSalary } from "@/lib/finance/tax-target";
import { money } from "@/lib/wealth/format";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { Metrics } from "../../shared/metrics";
import { Notice } from "../../shared/notice";
import { PlanningNumber } from "../fields/number";
import { scenarioResult } from "../scenario-result";

/**
 * Solves for gross salary at a target take-home amount and invalidates results when the
 * assumptions change.
 *
 * @param props - The active tax inputs and callback for applying a result.
 */
export const SalaryTarget = ({
    input,
    onApplySalary,
}: {
    input: TaxPlanningInput;
    onApplySalary: (annualCashSalary: number) => void;
}): JSX.Element => {
    const [target, setTarget] = useState(Number.NaN);
    const [period, setPeriod] = useState<PayrollPeriod | "annual">("annual");
    const [request, setRequest] = useState<{
        input: TaxPlanningInput;
        target: number;
        period: typeof period;
        output: ReturnType<
            typeof scenarioResult<ReturnType<typeof solveTargetSalary>>
        >;
    } | null>(null);

    // Hide a calculated result as soon as any of the assumptions used to produce it change
    const output =
        request?.input === input &&
        request.target === target &&
        request.period === period
            ? request.output
            : null;
    const result = output?.result;

    return (
        <div className="space-y-5">
            <p className="text-sm text-kumo-subtle">
                Find an annual base salary for your target cash after tax and
                contributions. This uses the annual tax assessment above,
                including its other income, deductions, study loan, super and
                packaging settings. Family Tax Benefit and payslip withholding
                are excluded.
            </p>

            <FormGrid>
                <PlanningNumber
                    label="Target take-home pay (AUD)"
                    required
                    value={target}
                    onValueChange={setTarget}
                />

                <SelectField
                    label="Target pay frequency"
                    value={period}
                    onValueChange={(value) => setPeriod(value as typeof period)}
                >
                    <option value="annual">Annually</option>

                    <option value="monthly">Monthly average</option>

                    <option value="fortnightly">Fortnightly average</option>

                    <option value="weekly">Weekly average</option>
                </SelectField>
            </FormGrid>

            <Button
                type="button"
                variant="secondary"
                disabled={!Number.isFinite(target) || target < 0}
                onClick={() =>
                    setRequest({
                        input,
                        target,
                        period,
                        output: scenarioResult(() =>
                            solveTargetSalary(
                                input,
                                target *
                                    (period === "annual"
                                        ? 1
                                        : PAYROLL_PERIODS[period]),
                            ),
                        ),
                    })
                }
            >
                Calculate target salary
            </Button>

            {output?.error && <Notice role="alert">{output.error}</Notice>}

            {result?.status === "unsupported" && (
                <Notice role="alert">{result.reasons.join(" ")}</Notice>
            )}

            {result?.status === "solved" && (
                <>
                    <Metrics
                        items={[
                            {
                                label: "Annual base salary",
                                value: money(result.salary),
                                detail: "Cash salary, excluding employer super",
                            },
                            {
                                label: "Resulting annual take-home",
                                value: money(result.estimate.annualTakeHome),
                            },
                        ]}
                    />

                    <p className="text-sm text-kumo-subtle">
                        Applying this amount switches your salary to annual cash
                        pay excluding employer super, with 100% work and no
                        purchased leave. All other adjustments stay as entered.
                        The target uses 52 weekly or 26 fortnightly averages.
                        Tax thresholds can produce more than one salary that
                        meets a target.
                    </p>

                    {result.difference > 1 && (
                        <p className="text-sm text-kumo-subtle">
                            This supported result exceeds the target by{" "}
                            {money(result.difference)} a year because retained
                            income or tax thresholds affect the result.
                        </p>
                    )}

                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => onApplySalary(result.salary)}
                    >
                        Use this salary
                    </Button>
                </>
            )}
        </div>
    );
};
