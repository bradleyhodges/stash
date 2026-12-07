"use client";

import type { JSX, ReactNode } from "react";
import { LoanInputs } from "./inputs";
import { LoanResults } from "./results";
import { useLoanScenario } from "./use-scenario";

export const LoanScenario = ({
    heading,
    assumptions,
}: {
    heading: ReactNode;
    assumptions: ReactNode;
}): JSX.Element => {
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
};
