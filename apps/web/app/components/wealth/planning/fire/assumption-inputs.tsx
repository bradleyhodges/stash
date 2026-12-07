import type { JSX } from "react";
import { PlanningNumber } from "../fields/number";
import type { FireScenarioState } from "./use-scenario";

export const AssumptionInputs = ({
    state,
}: {
    state: FireScenarioState;
}): JSX.Element => {
    const { settings, update } = state;

    return (
        <>
            <PlanningNumber
                label="Current age"
                min="18"
                max="100"
                step="1"
                value={settings.currentAge}
                onValueChange={(value) => update("currentAge", value)}
            />

            <PlanningNumber
                label="Target age"
                min={settings.currentAge}
                max="100"
                step="1"
                value={settings.retirementAge}
                onValueChange={(value) => update("retirementAge", value)}
            />

            <PlanningNumber
                label="Expected nominal return (%/year)"
                help="Nominal return is the growth assumption before adjusting for inflation. This model then accounts for your inflation assumption. Enter a return after investment fees and taxes."
                min="-20"
                max="30"
                value={settings.expectedReturn}
                onValueChange={(value) => update("expectedReturn", value)}
                hint="After investment fees and taxes; an assumption, not a forecast."
            />

            <PlanningNumber
                label="Inflation (%/year)"
                max="20"
                value={settings.inflation}
                onValueChange={(value) => update("inflation", value)}
            />

            <PlanningNumber
                label="Withdrawal rate (%/year)"
                help="The target portfolio is based on annual spending divided by this rate. For example, 4% implies a target of 25 times yearly spending. This is a scenario assumption, not a guarantee."
                min="0.1"
                max="20"
                value={settings.withdrawalRate}
                onValueChange={(value) => update("withdrawalRate", value)}
                hint="Used to size the target. It does not guarantee sustainable withdrawals."
            />
        </>
    );
};
