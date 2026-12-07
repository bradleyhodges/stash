"use client";

import { Button } from "@repo/design-system/components/button";
import { useBrowserCapability } from "@repo/design-system/hooks/use-browser-capability";
import type { JSX } from "react";
import { useState } from "react";
import {
    estimatePayroll,
    INITIAL_PAYROLL_INPUT,
    PAYROLL_PERIODS,
    type PayrollInput,
    type PayrollPeriod,
    payrollYearDates,
} from "@/lib/finance/payroll";
import { PAYROLL_SOURCES } from "@/lib/finance/payroll-rates";
import type {
    TaxPlanningEstimate,
    TaxPlanningInput,
} from "@/lib/finance/tax-planning";
import { roundMoney } from "@/lib/finance/validation";
import { money } from "@/lib/wealth/format";
import { Field } from "../../forms/field";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { Metrics } from "../../shared/metrics";
import { Notice } from "../../shared/notice";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../../shared/section";
import { PlanningNumber } from "../fields/number";
import { scenarioResult } from "../scenario-result";
import { TaxDetails } from "./fields";
import { PayrollDeclarations } from "./payroll-declarations";
import { PayrollYearToDate } from "./payroll-ytd";
import { SalaryTarget } from "./salary-target";

/** Payroll declarations and actuals are deliberately local, independent of annual tax eligibility. */
export const TaxPayrollTools = (
    props: TaxPayrollToolsProps,
): JSX.Element | null => {
    const [revision, setRevision] = useState(0);
    // Local civil dates must be initialized in the browser, after hydration.
    const mounted = useBrowserCapability(browserReady);
    if (!mounted) return null;

    return (
        <PayrollToolsForYear
            key={`${props.input.year}:${revision}`}
            {...props}
            onReset={() => setRevision((value) => value + 1)}
        />
    );
};

interface TaxPayrollToolsProps {
    input: TaxPlanningInput;
    estimate: TaxPlanningEstimate | null;
    onApplySalary: (annualCashSalary: number) => void;
}

const browserReady = () => true;

/**
 * Builds a payroll draft for the selected tax year and lets the user apply an estimated
 * salary from it.
 *
 * @param props - The tax assumptions, current estimate and callbacks for salary or reset.
 */
const PayrollToolsForYear = ({
    input,
    estimate,
    onApplySalary,
    onReset,
}: TaxPayrollToolsProps & { onReset: () => void }) => {
    const { start, end } = payrollYearDates(input.year);
    const suggestedPay = (period: PayrollPeriod) =>
        estimate
            ? roundMoney(
                  Math.max(
                      0,
                      estimate.cashSalary +
                          estimate.overtime +
                          (input.allowancesTaxable ? input.allowances : 0) +
                          (input.bonusPeriod !== "annual" &&
                          !input.sacrificeBonus
                              ? estimate.cashBonus
                              : 0) -
                          input.salarySacrifice -
                          estimate.preTaxPackaging,
                  ) / PAYROLL_PERIODS[period],
              )
            : Number.NaN;
    const [draft, setDraft] = useState<PayrollInput>(() => {
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

        return {
            ...INITIAL_PAYROLL_INPUT,
            year: input.year,
            category: input.category,
            paymentDate: today < start ? start : today > end ? end : today,
            grossPay: suggestedPay("fortnightly"),
            hasStudyLoan: input.hasHelp,
        };
    });

    // Keep the draft's tax year and residency category in sync with the enclosing scenario
    const payroll = { ...draft, year: input.year, category: input.category };
    const update = <K extends keyof PayrollInput>(
        key: K,
        value: PayrollInput[K],
    ) => setDraft((current) => ({ ...current, [key]: value }));
    const outcome = scenarioResult(() => estimatePayroll(payroll));

    return (
        <Section>
            <SectionHeader>
                <SectionTitle>Pay and year-to-date tools</SectionTitle>

                <Button type="button" variant="secondary" onClick={onReset}>
                    Reset pay tools
                </Button>
            </SectionHeader>

            <SectionContent>
                <p className="text-sm text-kumo-subtle">
                    Optional tools for {input.year}. Payroll drafts and actual
                    totals stay in this session and reset when the financial
                    year changes.
                </p>

                <TaxDetails title="Payslip withholding">
                    <p className="text-sm text-kumo-subtle">
                        ATO regular-pay withholding for one employer, using the
                        tax category above. Enter taxable cash pay after pre-tax
                        payroll deductions and before withholding. Employer
                        super, investment income and personal tax deductions are
                        excluded.
                    </p>

                    <FormGrid>
                        <PlanningNumber
                            label="Taxable cash pay each period (AUD)"
                            required
                            value={draft.grossPay}
                            onValueChange={(value) => update("grossPay", value)}
                        />

                        <SelectField
                            label="Payroll frequency"
                            value={draft.period}
                            onValueChange={(value) => {
                                const period = value as PayrollPeriod;
                                setDraft((current) => ({
                                    ...current,
                                    period,
                                    grossPay: roundMoney(
                                        (current.grossPay *
                                            PAYROLL_PERIODS[current.period]) /
                                            PAYROLL_PERIODS[period],
                                    ),
                                }));
                            }}
                        >
                            <option value="weekly">Weekly</option>

                            <option value="fortnightly">Fortnightly</option>

                            <option value="monthly">Monthly</option>

                            <option value="quarterly">Quarterly</option>
                        </SelectField>

                        <Field
                            label="Payroll payment date"
                            type="date"
                            required
                            min={start}
                            max={end}
                            value={draft.paymentDate}
                            onValueChange={(value) =>
                                update("paymentDate", value)
                            }
                        />
                    </FormGrid>

                    <Button
                        type="button"
                        variant="secondary"
                        disabled={!estimate}
                        onClick={() =>
                            update("grossPay", suggestedPay(draft.period))
                        }
                    >
                        Use regular pay from annual scenario
                    </Button>

                    {!estimate && (
                        <p className="text-sm text-kumo-subtle">
                            Complete the annual scenario to use its regular-pay
                            suggestion. Your entered payroll figures are kept
                            below.
                        </p>
                    )}

                    <p className="text-sm text-kumo-subtle">
                        This suggestion spreads salary, overtime, taxable
                        allowances and recurring cash bonuses over the normal
                        pay frequency, after entered salary packaging. It
                        excludes other employment and annual bonuses. Adjust it
                        to your actual regular pay.
                    </p>

                    <PayrollDeclarations input={payroll} update={update} />

                    {outcome.error && (
                        <Notice role="alert">{outcome.error}</Notice>
                    )}

                    {outcome.result && (
                        <>
                            <Metrics
                                items={[
                                    {
                                        label: "PAYG tax withheld",
                                        value: money(
                                            outcome.result.incomeTaxWithheld,
                                        ),
                                        detail: "Includes payroll Medicare, after declared adjustments",
                                    },
                                    {
                                        label: "Study-loan withholding",
                                        value: money(
                                            outcome.result.studyLoanWithheld,
                                        ),
                                    },
                                    {
                                        label: "Total withheld per pay",
                                        value: money(
                                            outcome.result.totalWithheld,
                                        ),
                                    },
                                    {
                                        label: "Cash after withholding",
                                        value: money(outcome.result.netPay),
                                        detail: "Before post-tax deductions",
                                    },
                                ]}
                            />

                            <p className="text-sm text-kumo-subtle">
                                {outcome.result.schedule}. Declared tax offset:{" "}
                                {money(outcome.result.taxOffset)}; family
                                Medicare adjustment:{" "}
                                {money(outcome.result.medicareAdjustment)} per
                                pay.
                            </p>
                        </>
                    )}

                    <p className="text-sm text-kumo-subtle">
                        Withholding is a tax payment, not your final assessment.
                        Study-loan withholding is calculated separately and is
                        not capped at the remaining debt. Your annual assessment
                        can also include salary-sacrifice add-backs and the
                        Medicare surcharge. One-off bonuses, back pay,
                        termination payments and employer-specific variations
                        require their separate ATO schedules. For 2025–26, the
                        payment date selects the study-loan rules before or from
                        24 September 2025.
                    </p>
                </TaxDetails>

                <TaxDetails title="Project actual year-to-date pay">
                    <PayrollYearToDate payroll={payroll} />
                </TaxDetails>

                <TaxDetails title="Salary for a take-home target">
                    <SalaryTarget input={input} onApplySalary={onApplySalary} />
                </TaxDetails>

                <TaxDetails title="Payroll rule sources">
                    <ul className="list-disc space-y-2 pl-5 text-sm">
                        {PAYROLL_SOURCES.map((source) => (
                            <li key={source.href}>
                                <a
                                    className="underline underline-offset-4"
                                    href={source.href}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    {source.title}
                                </a>
                            </li>
                        ))}
                    </ul>
                </TaxDetails>
            </SectionContent>
        </Section>
    );
};
