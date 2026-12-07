"use client";

import type { JSX, ReactNode } from "react";
import { targetSalaryInput } from "@/lib/finance/tax-target";
import { TaxAssumptions } from "./assumptions";
import { TaxFamilyBenefits } from "./family-benefits";
import { TaxInputs } from "./inputs";
import { TaxPayrollTools } from "./payroll-tools";
import { TaxResults } from "./results";
import { useTaxScenario } from "./use-scenario";

export const TaxScenario = ({
    headings,
    assumptions,
    sources,
    lots,
}: {
    headings: Record<"inputs" | "assumptions" | "results", ReactNode>;
    assumptions: ReactNode;
    sources: ReactNode;
    lots: ReactNode;
}): JSX.Element => {
    const state = useTaxScenario();

    return (
        <div className="space-y-8">
            <TaxInputs state={state} heading={headings.inputs} />

            <TaxAssumptions
                state={state}
                heading={headings.assumptions}
                notice={assumptions}
            />

            <TaxResults state={state} heading={headings.results} />

            <TaxPayrollTools
                key={state.resetRevision}
                input={state.input}
                estimate={state.estimate}
                onApplySalary={(salary) =>
                    state.setInput((current) =>
                        targetSalaryInput(current, salary),
                    )
                }
            />

            <TaxFamilyBenefits state={state.family} />

            {sources}

            {lots}
        </div>
    );
};
