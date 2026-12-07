"use client";

import type { JSX, ReactNode } from "react";
import { PlanningCheck } from "../fields/check";
import { PlanningError } from "../scenario-error";
import { LotsResults } from "./results";
import { TradesForm } from "./trades-form";
import { useLotsScenario } from "./use-scenario";

export const LotsScenario = ({
    headings,
    intro,
    footer,
}: {
    headings: Record<"trades" | "results", ReactNode>;
    intro: ReactNode;
    footer: ReactNode;
}): JSX.Element => {
    const state = useLotsScenario();
    const { trades, confirmed, setConfirmed, calculation } = state;

    return (
        <div className="mt-5 space-y-5">
            {intro}

            <TradesForm state={state} heading={headings.trades} />

            {trades.length > 0 && (
                <PlanningCheck
                    label="This is the complete acquisition and disposal history for this scenario"
                    checked={confirmed}
                    onChange={setConfirmed}
                />
            )}

            <PlanningError message={calculation?.error ?? null} />

            <LotsResults state={state} heading={headings.results} />

            {footer}
        </div>
    );
};
