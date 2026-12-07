import type { JSX, ReactNode } from "react";
import { money } from "@/lib/wealth/format";
import { Metrics } from "../../shared/metrics";
import { MatchedLots } from "./matched-lots";
import type { LotsScenarioState } from "./use-scenario";

export const LotsResults = ({
    state,
    heading,
}: {
    state: LotsScenarioState;
    heading: ReactNode;
}): JSX.Element => {
    const { summary, calculation } = state;

    return (
        <>
            {summary && (
                <Metrics
                    items={[
                        {
                            label: "Realised gain / loss",
                            value: money(
                                summary.realisedGain,
                                summary.currency,
                            ),
                        },
                        {
                            label: "Gains before losses",
                            value: money(
                                summary.capitalGains,
                                summary.currency,
                            ),
                        },
                        {
                            label: "Capital losses",
                            value: money(
                                summary.capitalLosses,
                                summary.currency,
                            ),
                        },
                        {
                            label: "Gains held over 12 months",
                            value: money(
                                summary.longHeldGains,
                                summary.currency,
                            ),
                            detail: "Holding period only; no tax discount applied",
                        },
                    ]}
                />
            )}

            {calculation?.result && calculation.result.sales.length > 0 && (
                <MatchedLots state={state} heading={heading} />
            )}
        </>
    );
};
