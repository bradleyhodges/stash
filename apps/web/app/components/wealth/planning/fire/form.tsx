import type { JSX, ReactNode } from "react";
import { FormGrid } from "../../forms/form-layout";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { ScenarioCurrency } from "../scenario-currency";
import { PlanningError } from "../scenario-error";
import { FireActions } from "./actions";
import { AssumptionInputs } from "./assumption-inputs";
import { IncomeInputs } from "./income-inputs";
import { PortfolioInputs } from "./portfolio-inputs";
import { SuperInputs } from "./super-inputs";
import type { FireScenarioState } from "./use-scenario";

export const FireForm = ({
    state,
    heading,
    notice,
}: {
    state: FireScenarioState;
    heading: ReactNode;
    notice: ReactNode;
}): JSX.Element => {
    const { pending, data, query, saveMessage, saveError, error } = state;

    return (
        <Section>
            <SectionHeader>
                {heading}

                <FireActions state={state} />
            </SectionHeader>

            <SectionContent>
                <ScenarioCurrency currency={state.currency} />

                <fieldset
                    disabled={pending}
                    className="space-y-4 disabled:opacity-70"
                >
                    <FormGrid>
                        <PortfolioInputs state={state} />

                        <IncomeInputs state={state} />

                        <AssumptionInputs state={state} />
                    </FormGrid>

                    <SuperInputs state={state} />
                </fieldset>

                {notice}

                {!data && (
                    <p role="status" className="text-sm text-kumo-subtle">
                        {query.error
                            ? `${query.error.message} Manual scenarios are still available.`
                            : "Loading saved assumptions and portfolio options…"}
                    </p>
                )}

                {saveMessage && (
                    <p
                        role="status"
                        className="text-sm text-emerald-700 dark:text-emerald-400"
                    >
                        {saveMessage}
                    </p>
                )}

                <PlanningError message={saveError ?? error} />
            </SectionContent>
        </Section>
    );
};
