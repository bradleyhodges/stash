"use client";
import { useState } from "react";

import { type LoanScenario, projectLoanPayoff } from "@/lib/finance/loan";

import { scenarioResult } from "../scenario-result";

export function useLoanScenario() {
    const [input, setInput] = useState<LoanScenario>({
        principal: 0,
        annualRate: 0,
        monthlyPayment: 0,
        monthlyFee: 0,
        maxMonths: 600,
    });
    const [extra, setExtra] = useState(0);
    const [page, setPage] = useState(1);
    const update = (key: keyof LoanScenario, value: number) => {
        setInput((current) => ({ ...current, [key]: value }));
        setPage(1);
    };
    const base = scenarioResult(() => projectLoanPayoff(input));
    const { result, error } = scenarioResult(() => {
        if (!Number.isFinite(extra) || extra < 0)
            throw new RangeError(
                "Extra monthly payment must be zero or greater.",
            );

        return projectLoanPayoff({
            ...input,
            monthlyPayment: input.monthlyPayment + extra,
        });
    });
    const totalPages = Math.max(
        1,
        Math.ceil((result?.schedule.length ?? 0) / 12),
    );
    const activePage = Math.min(page, totalPages);

    return {
        input,
        update,
        extra,
        setExtra,
        setPage,
        base,
        result,
        error,
        totalPages,
        activePage,
    };
}
export type LoanScenarioState = ReturnType<typeof useLoanScenario>;
