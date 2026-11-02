"use client";
import type { ReactNode } from "react";

import { LoanInputs } from "./inputs";
import { LoanResults } from "./results";
import { useLoanScenario } from "./use-scenario";

export function LoanScenario({
    heading,
    assumptions,
}: {
    heading: ReactNode;
    assumptions: ReactNode;
}) {
    const state = useLoanScenario();

    return (
        <div className="space-y-8">
            <LoanInputs
                state={state}
                heading={heading}
                assumptions={assumptions}
            />
            <LoanResults state={state} />
        </div>
    );
}
