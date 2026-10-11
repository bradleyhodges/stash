"use client";
import { useState } from "react";
import { estimateResidentSalary, type SalaryScenario } from "@/lib/finance/tax";
import { scenarioResult } from "../scenario-result";

const INITIAL: SalaryScenario = {
    year: "2026-27",
    salary: 0,
    bonus: 0,
    salaryIncludesSuper: false,
    bonusIsOrdinaryEarnings: true,
    salarySacrifice: 0,
    hasHelp: false,
    repayableHelpDebt: 0,
    supportedProfileConfirmed: false,
    hospitalCoverFullYear: false,
};

export function useTaxScenario() {
    const [input, setInput] = useState(INITIAL);
    const update = <K extends keyof SalaryScenario>(
        key: K,
        value: SalaryScenario[K],
    ) => setInput((current) => ({ ...current, [key]: value }));
    const { result, error } = scenarioResult(() =>
        estimateResidentSalary(input),
    );
    const estimate = result?.status === "estimated" ? result : null;
    const rows = estimate
        ? ([
              ["Cash salary and bonus", estimate.cashEarnings],
              ["Salary sacrificed to super", -estimate.salarySacrifice],
              ["Taxable income (whole dollars)", estimate.taxableIncome],
              ["Income tax before offset", estimate.incomeTaxBeforeOffset],
              ["Low income offset applied", -estimate.litoApplied],
              ["Medicare levy", estimate.medicareLevy],
              ["HELP compulsory repayment", estimate.helpRepayment],
              ["Annual cash after tax and HELP", estimate.annualTakeHome],
          ] as const)
        : [];
    return { input, update, result, error, estimate, rows };
}
export type TaxScenarioState = ReturnType<typeof useTaxScenario>;
