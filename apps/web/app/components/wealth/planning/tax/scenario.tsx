"use client";
import type { ReactNode } from "react";
import { TaxAssumptions } from "./assumptions";
import { TaxFamilyBenefits } from "./family-benefits";
import { TaxInputs } from "./inputs";
import { TaxResults } from "./results";
import { useTaxScenario } from "./use-scenario";

export function TaxScenario({
    headings,
    assumptions,
    sources,
    lots,
}: {
    headings: Record<"inputs" | "assumptions" | "results", ReactNode>;
    assumptions: ReactNode;
    sources: ReactNode;
    lots: ReactNode;
}) {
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
            <TaxFamilyBenefits state={state.family} />
            {sources}
            {lots}
        </div>
    );
}
