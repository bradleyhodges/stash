import type { JSX, ReactNode } from "react";
import { FormGrid } from "../../forms/form-layout";
import { OptionalFields } from "../../forms/optional-fields";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { PlanningNumber } from "../fields/number";
import { ScenarioCurrency } from "../scenario-currency";
import type { LoanScenarioState } from "./use-scenario";

export const LoanInputs = ({
    state,
    heading,
    assumptions,
}: {
    state: LoanScenarioState;
    heading: ReactNode;
    assumptions: ReactNode;
}): JSX.Element => {
    const { input, extra, setExtra, setPage, update, currency } = state;

    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>

            <SectionContent>
                <ScenarioCurrency currency={currency} />

                <FormGrid>
                    <PlanningNumber
                        label="Current balance"
                        currency={currency}
                        value={input.principal}
                        onValueChange={(value) => update("principal", value)}
                    />

                    <PlanningNumber
                        label="Annual interest rate (%)"
                        max="100"
                        value={input.annualRate}
                        onValueChange={(value) => update("annualRate", value)}
                    />

                    <PlanningNumber
                        label="Monthly payment"
                        currency={currency}
                        value={input.monthlyPayment}
                        onValueChange={(value) =>
                            update("monthlyPayment", value)
                        }
                        help="The total payment covers interest, fees and principal."
                    />

                    <PlanningNumber
                        label="Extra monthly payment"
                        currency={currency}
                        help="An additional amount above the regular monthly payment. Compare the payoff date and interest with the baseline to see its effect. This does not schedule a real repayment."
                        value={extra}
                        onValueChange={(value) => {
                            setExtra(value);
                            setPage(1);
                        }}
                    />
                </FormGrid>

                <OptionalFields title="Fees & calculation assumptions">
                    <FormGrid>
                        <PlanningNumber
                            label="Monthly fee"
                            currency={currency}
                            value={input.monthlyFee ?? 0}
                            onValueChange={(value) =>
                                update("monthlyFee", value)
                            }
                        />

                        <PlanningNumber
                            label="Projection limit (months)"
                            min="1"
                            max="1200"
                            step="1"
                            value={input.maxMonths ?? 600}
                            onValueChange={(value) =>
                                update("maxMonths", value)
                            }
                        />
                    </FormGrid>

                    {assumptions}
                </OptionalFields>
            </SectionContent>
        </Section>
    );
};
