import type { JSX, ReactNode } from "react";
import { money, percent } from "@/lib/wealth/format";
import { Metrics } from "../../shared/metrics";
import { Notice } from "../../shared/notice";
import { PlanningChart } from "../chart";
import { FireProjectionTable } from "./projection-table";
import type { FireScenarioState } from "./use-scenario";

export const FireResults = ({
    state,
    footer,
}: {
    state: FireScenarioState;
    footer: ReactNode;
}): JSX.Element | null => {
    const { settings, result, currency } = state;
    if (!result) return null;

    return (
        <>
            <Metrics
                items={[
                    {
                        label: "Accessible FIRE target",
                        value: money(result.targetPortfolio, currency),
                    },
                    {
                        label: "Projected FIRE age",
                        value:
                            settings.annualExpenses === 0
                                ? "Enter spending"
                                : result.yearsToFire === null
                                  ? "Not reached"
                                  : settings.currentAge + result.yearsToFire,
                        detail: "Accessible assets only · within 100 years",
                    },
                    {
                        label: "Annual saving",
                        value: money(
                            settings.annualIncome - settings.annualExpenses,
                            currency,
                        ),
                    },
                    {
                        label: "Real return",
                        value: percent(result.realReturn * 100),
                    },
                ]}
            />

            {result.depletedAfterYears !== null && (
                <Notice>
                    Accessible assets are depleted after{" "}
                    {result.depletedAfterYears} years under this spending
                    scenario. Later values stop at zero; borrowing to fund the
                    shortfall is not modelled.
                </Notice>
            )}

            {settings.annualExpenses > 0 && result.yearsToFire === null && (
                <Notice>
                    The accessible portfolio does not reach the target within
                    100 years under these assumptions.
                </Notice>
            )}

            <PlanningChart
                currency={currency}
                xLabel="Age"
                label="Accessible portfolio by age"
                secondaryLabel={
                    settings.includeSuper ? "Super · separate" : undefined
                }
                target={result.targetPortfolio}
                points={result.trajectory
                    .filter(
                        (year) =>
                            year.age <=
                            Math.max(
                                settings.retirementAge,
                                Math.min(
                                    100,
                                    result.yearsToFire === null
                                        ? settings.retirementAge
                                        : settings.currentAge +
                                              result.yearsToFire +
                                              5,
                                ),
                            ),
                    )
                    .map((year) => ({
                        x: year.age,
                        value: year.accessible,
                        secondary: settings.includeSuper
                            ? year.super
                            : undefined,
                    }))}
            />

            <FireProjectionTable state={state} />

            {footer}
        </>
    );
};
