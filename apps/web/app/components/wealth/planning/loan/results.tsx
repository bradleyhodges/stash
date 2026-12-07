import type { JSX } from "react";
import { money } from "@/lib/wealth/format";
import { Metrics } from "../../shared/metrics";
import { Notice } from "../../shared/notice";
import { PlanningChart } from "../chart";
import { PlanningError } from "../scenario-error";
import { LoanSchedule } from "./schedule";
import type { LoanScenarioState } from "./use-scenario";

export const LoanResults = ({
    state,
}: {
    state: LoanScenarioState;
}): JSX.Element => {
    const { input, base, result, error, currency } = state;

    return (
        <>
            <PlanningError message={error ?? base.error} />

            {input.principal === 0 && (
                <p className="text-sm text-muted-foreground">
                    Enter a loan balance and monthly payment to see your payoff
                    timeline.
                </p>
            )}

            {result && input.principal > 0 && (
                <>
                    {result.status === "non-amortising" && (
                        <Notice>
                            Your payment does not cover the first month's
                            interest and fees. The balance will not reduce under
                            these assumptions.
                        </Notice>
                    )}

                    {result.status === "horizon" && (
                        <Notice>
                            The balance is not paid off within {input.maxMonths}{" "}
                            months. Remaining balance:{" "}
                            {money(result.remainingBalance, currency)}.
                        </Notice>
                    )}

                    <Metrics
                        items={[
                            {
                                label: "Payoff",
                                value:
                                    result.months === null
                                        ? "Not reached"
                                        : `${result.months} months`,
                                detail: "Including the extra monthly payment",
                            },
                            {
                                label: "Total interest",
                                value: money(result.totalInterest, currency),
                                detail:
                                    result.status !== "paid-off"
                                        ? "For the calculated period only"
                                        : undefined,
                            },
                            {
                                label: "Total fees",
                                value: money(result.totalFees, currency),
                            },
                            {
                                label: "Interest saved",
                                value:
                                    result.status === "paid-off" &&
                                    base.result?.status === "paid-off"
                                        ? money(
                                              base.result.totalInterest -
                                                  result.totalInterest,
                                              currency,
                                          )
                                        : "Not available",
                                detail: "Compared with the base payment",
                            },
                        ]}
                    />

                    {result.schedule.length > 1 && (
                        <PlanningChart
                            currency={currency}
                            xLabel="Month"
                            label="Balance owing by month"
                            points={[
                                { x: 0, value: input.principal },
                                ...result.schedule.map((month) => ({
                                    x: month.month,
                                    value: month.closingBalance,
                                })),
                            ]}
                        />
                    )}

                    {result.schedule.length > 0 && (
                        <LoanSchedule state={state} />
                    )}
                </>
            )}
        </>
    );
};
