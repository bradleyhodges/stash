import type { ReactElement, ReactNode } from "react";
import type { IncomeState } from "@/lib/income/types";
import { EmptyState } from "../../wealth/shared/empty-state";
import {
    Section,
    SectionContent,
    SectionHeader,
} from "../../wealth/shared/section";
import { Status } from "../../wealth/shared/status";
import { ArchiveIncome } from "../shared/archive";
import { IncomeRuleForm } from "./form";

/** Displays the current matching-rule page and offers editing and archive actions. */
export const RulesSection = ({
    state,
    heading,
}: {
    state: IncomeState;
    heading: ReactNode;
}): ReactElement => {
    return (
        <Section>
            <SectionHeader>
                {heading}

                <IncomeRuleForm state={state} />
            </SectionHeader>

            <SectionContent>
                {state.rules.length ? (
                    <div className="divide-y divide-kumo-line">
                        {state.rules.map((row) => (
                            <div
                                key={row.id}
                                className="flex flex-wrap justify-between gap-4 py-4"
                            >
                                <div>
                                    <div className="text-sm font-medium">
                                        {row.name}
                                    </div>

                                    <p className="mt-1 text-sm text-kumo-subtle">
                                        {row.provider === "bank"
                                            ? "Bank"
                                            : "Stripe"}{" "}
                                        ·{" "}
                                        {row.field === "metadata"
                                            ? `metadata ${row.metadataKey}`
                                            : row.field === "customerId"
                                              ? "customer ID"
                                              : "description"}{" "}
                                        {row.match === "exact"
                                            ? "equals"
                                            : "contains"}{" "}
                                        “{row.pattern}”
                                    </p>

                                    <div className="mt-2">
                                        <Status
                                            tone={
                                                row.enabled ? "good" : "neutral"
                                            }
                                        >
                                            {row.enabled ? "Enabled" : "Paused"}
                                        </Status>
                                    </div>
                                </div>

                                <div className="flex gap-1">
                                    <IncomeRuleForm state={state} rule={row} />

                                    <ArchiveIncome
                                        action="rule.archive"
                                        id={row.id}
                                        name={row.name}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        title="Recognise income as it arrives"
                        description="Create a rule here or start with an existing receipt. Use a distinctive employer reference or a Stripe customer ID for precise matching."
                    />
                )}
            </SectionContent>
        </Section>
    );
};
