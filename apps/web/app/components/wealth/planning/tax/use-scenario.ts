"use client";

import type { Dispatch, SetStateAction } from "react";
import { useState } from "react";
import type {
    TaxPlanningEstimate,
    TaxPlanningResult,
} from "@/lib/finance/tax-planning";
import {
    estimateTaxPlanning,
    INITIAL_TAX_PLANNING_INPUT,
    type TaxPlanningInput,
} from "@/lib/finance/tax-planning";
import { scenarioResult } from "../scenario-result";
import { useFamilyBenefits } from "./use-family-benefits";

type TaxScenario = {
    input: TaxPlanningInput;
    update: <Key extends keyof TaxPlanningInput>(
        key: Key,
        value: TaxPlanningInput[Key],
    ) => void;
    setInput: Dispatch<SetStateAction<TaxPlanningInput>>;
    result: TaxPlanningResult | null;
    error: string | null;
    estimate: TaxPlanningEstimate | null;
    rows: readonly (readonly [string, number])[];
    family: ReturnType<typeof useFamilyBenefits>;
    resetRevision: number;
    reset: () => void;
};

/**
 * Keeps payroll and family-benefit assumptions in sync with the current tax estimate.
 *
 * @returns The editable assumptions, available calculations and reset action.
 */
export const useTaxScenario = (): TaxScenario => {
    const [resetRevision, setResetRevision] = useState(0);
    const [input, setInput] = useState<TaxPlanningInput>(
        INITIAL_TAX_PLANNING_INPUT,
    );
    const update = <K extends keyof TaxPlanningInput>(
        key: K,
        value: TaxPlanningInput[K],
    ) => setInput((current) => ({ ...current, [key]: value }));
    const { result, error } = scenarioResult(() => estimateTaxPlanning(input));
    const estimate = result?.status === "estimated" ? result : null;
    const family = useFamilyBenefits(input, estimate);
    const rows: readonly (readonly [string, number])[] = estimate
        ? [
              ["Salary, bonus, overtime & allowances", estimate.cashEarnings],
              [
                  "Non-assessable allowances",
                  input.allowancesTaxable ? 0 : -input.allowances,
              ],
              ["Salary sacrificed to super", -estimate.salarySacrifice],
              ["Other pre-tax salary packaging", -estimate.preTaxPackaging],
              [
                  "Interest, dividends & other taxable income",
                  input.interest + input.dividends + input.otherTaxableIncome,
              ],
              ["Franking credit gross-up", input.frankingCredits],
              ["Net taxable capital gains", input.netCapitalGains],
              [
                  "Net business profit",
                  Math.max(0, input.businessIncome - input.businessExpenses),
              ],
              ["Rental receipts", input.rentalIncome],
              ["Assessable income", estimate.assessableIncome],
              [
                  "Entered tax deductions",
                  -(estimate.deductions - estimate.standardDeduction),
              ],
              ["Standard work deduction top-up", -estimate.standardDeduction],
              ["Taxable income", estimate.taxableIncome],
              ["Income tax before offsets", estimate.incomeTaxBeforeOffset],
              ["Low income tax offset", -estimate.litoApplied],
              ["Senior & pensioner offset", -estimate.seniorOffsetApplied],
              [
                  "Spouse super contribution offset",
                  -estimate.spouseOffsetApplied,
              ],
              ["Other non-refundable offsets", -estimate.otherOffsetsApplied],
              ["Foreign income tax offset", -estimate.foreignTaxOffsetApplied],
              ["Franking & refundable credits", -estimate.refundableOffsets],
              ["Medicare levy", estimate.medicareLevy],
              ["Medicare levy surcharge", estimate.medicareSurcharge],
              ["Student loan repayment", estimate.helpRepayment],
              [
                  "Personal & spouse super paid from cash",
                  -estimate.personalSuper,
              ],
              ["After-tax lease deductions", -input.leasePostTax],
              ["Cash after tax & contributions", estimate.annualTakeHome],
          ]
        : [];

    return {
        input,
        update,
        setInput,
        result,
        error,
        estimate,
        rows,
        family,
        resetRevision,
        reset: () => {
            setResetRevision((current) => current + 1);
            setInput(INITIAL_TAX_PLANNING_INPUT);
            family.reset();
        },
    };
};

export type TaxScenarioState = ReturnType<typeof useTaxScenario>;
