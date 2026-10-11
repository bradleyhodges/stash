import type { ReactNode } from "react";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { PlanningCheck } from "../fields/check";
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
    const { input, update, result, error } = state;
    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>
            <SectionContent>
                {notice}
                <PlanningCheck
                    label="These assumptions describe my scenario"
                    checked={input.supportedProfileConfirmed}
                    onChange={(value) =>
                        update("supportedProfileConfirmed", value)
                    }
                />
                <PlanningCheck
                    label="I have appropriate private hospital cover for the whole year"
                    checked={input.hospitalCoverFullYear}
                    onChange={(value) => update("hospitalCoverFullYear", value)}
                />
                <p className="text-kumo-subtle text-sm leading-5">
                    Medicare levy surcharge is outside this model. Cash earnings
                    are limited to $200,000 and contributions to the standard
                    annual cap.{" "}
                    {input.year === "2026-27" &&
                        "Medicare uses the currently enacted $28,011 / $35,013 single thresholds; later legislation may revise annual thresholds."}
                </p>
                <PlanningError message={error} />
                {result?.status === "unsupported" && (
                    <div
                        role="status"
                        className="space-y-1 text-kumo-subtle text-sm"
                    >
                        {result.reasons.map((reason) => (
                            <p key={reason}>{reason}</p>
                        ))}
                    </div>
                )}
            </SectionContent>
        </Section>
    );
}
