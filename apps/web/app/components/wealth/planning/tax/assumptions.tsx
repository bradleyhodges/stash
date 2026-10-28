import type { ReactNode } from "react";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { PlanningError } from "../scenario-error";
import type { TaxScenarioState } from "./use-scenario";

export function TaxAssumptions({
    state,
    heading,
    notice,
}: {
    state: TaxScenarioState;
    heading: ReactNode;
    notice: ReactNode;
}) {
    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>
            <SectionContent>
                {notice}
                <PlanningError message={state.error} />
                {state.result?.status === "unsupported" && (
                    <div
                        role="status"
                        className="text-kumo-subtle space-y-2 text-sm"
                    >
                        {state.result.reasons.map((reason) => (
                            <p key={reason}>{reason}</p>
                        ))}
                    </div>
                )}
                {state.estimate && state.estimate.warnings.length > 0 && (
                    <ul className="text-kumo-subtle list-disc space-y-2 pl-5 text-sm leading-5">
                        {state.estimate.warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                        ))}
                    </ul>
                )}
            </SectionContent>
        </Section>
    );
}
