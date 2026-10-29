import type { ReactNode } from "react";

import type { TaxPlanningInput } from "@/lib/finance/tax-planning";

import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";
import type { TaxScenarioState } from "./use-scenario";

type KeysOfType<T> = {
    [K in keyof TaxPlanningInput]: TaxPlanningInput[K] extends T ? K : never;
}[keyof TaxPlanningInput];

export function TaxNumber({
    state,
    field,
    label,
    help,
    max,
    step,
}: {
    state: TaxScenarioState;
    field: KeysOfType<number>;
    label: string;
    help?: string;
    max?: string;
    step?: string;
}) {
    return (
        <PlanningNumber
            label={label}
            required
            value={state.input[field]}
            help={help}
            max={max ?? "1000000000000"}
            step={step}
            onValueChange={(value) => state.update(field, value)}
        />
    );
}

export function TaxCheck({
    state,
    field,
    label,
}: {
    state: TaxScenarioState;
    field: KeysOfType<boolean>;
    label: string;
}) {
    return (
        <PlanningCheck
            label={label}
            checked={state.input[field]}
            onChange={(value) => state.update(field, value)}
        />
    );
}

export function TaxDetails({
    title,
    children,
}: {
    title: string;
    children: ReactNode;
}) {
    return (
        <details className="group border-t border-kumo-line pt-3">
            <summary className="min-h-10 cursor-pointer py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary">
                {title}
            </summary>
            <div className="space-y-5 pt-4 pb-2">{children}</div>
        </details>
    );
}
