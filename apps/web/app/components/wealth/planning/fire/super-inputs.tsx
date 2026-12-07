import type { JSX } from "react";
import { FormGrid } from "../../forms/form-layout";
import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";
import type { FireScenarioState } from "./use-scenario";

export const SuperInputs = ({
    state,
}: {
    state: FireScenarioState;
}): JSX.Element => {
    const {
        settings,
        update,
        superBalance,
        setSuperBalance,
        superContribution,
        setSuperContribution,
        currency,
    } = state;
    if (currency !== "AUD")
        return (
            <p className="text-sm text-kumo-subtle">
                Superannuation projections are currently available for AUD
                scenarios only.
            </p>
        );

    return (
        <>
            <PlanningCheck
                label="Show super separately in the projection"
                checked={settings.includeSuper}
                onChange={(value) => update("includeSuper", value)}
            />

            {settings.includeSuper && (
                <FormGrid>
                    <PlanningNumber
                        label="Current super balance (AUD)"
                        value={superBalance}
                        onValueChange={setSuperBalance}
                    />

                    <PlanningNumber
                        label="Annual net super contribution (AUD)"
                        value={superContribution}
                        onValueChange={setSuperContribution}
                        hint="After contributions tax. This amount is separate from the accessible portfolio saving."
                    />
                </FormGrid>
            )}
        </>
    );
};
