import type { ReactElement } from "react";
import { FieldSample, FieldsSample } from "../../loading/fields";
import { FormGrid } from "../forms/form-layout";
import {
    Section,
    SectionContent,
    SectionHeader,
    SectionTitle,
} from "../shared/section";

/** Reserve the first form without creating a draft or loading the calculation modules. */
export const CalculatorSample = ({
    calculator,
}: {
    calculator: "fire" | "loan";
}): ReactElement => {
    const retirement = calculator === "fire";

    return (
        <div className="space-y-8">
            <Section>
                <SectionHeader>
                    <SectionTitle>
                        {retirement ? "Financial independence" : "Loan payoff"}
                    </SectionTitle>

                    {retirement && (
                        <div className="flex flex-wrap gap-2">
                            <div
                                skullet-block=""
                                className="h-9 w-48 rounded-lg"
                            />

                            <div
                                skullet-block=""
                                className="h-9 w-40 rounded-lg"
                            />
                        </div>
                    )}
                </SectionHeader>

                <SectionContent>
                    <p className="text-sm">
                        Scenario currency and conversion settings
                    </p>

                    {retirement ? (
                        <>
                            <FormGrid>
                                {[
                                    "Accessible portfolio source",
                                    "Accessible portfolio",
                                    "Income and spending source",
                                ].map((label) => (
                                    <div key={label} className="space-y-2">
                                        <FieldSample label={label} />

                                        <p className="max-w-md text-sm">
                                            These inputs use the accounts and
                                            income available to this scenario.
                                        </p>
                                    </div>
                                ))}

                                <div
                                    skullet-block=""
                                    className="h-44 rounded-xl sm:h-36"
                                />
                            </FormGrid>

                            <FormGrid>
                                <FieldSample label="Current age" />

                                <FieldSample label="Target age" />

                                <div className="space-y-1">
                                    <FieldSample label="Expected nominal return" />

                                    <p className="text-sm">
                                        Annual return after fees and before
                                        adjusting for inflation.
                                    </p>
                                </div>

                                <FieldSample label="Inflation" />

                                <div className="space-y-1">
                                    <FieldSample label="Withdrawal rate" />

                                    <p className="text-sm">
                                        Target portfolio size based on annual
                                        spending.
                                    </p>
                                </div>
                            </FormGrid>

                            <p className="text-sm">
                                Show super separately in the projection
                            </p>

                            <div
                                skullet-block=""
                                className="h-48 rounded-lg sm:h-14"
                            />
                        </>
                    ) : (
                        <>
                            <FieldsSample
                                labels={[
                                    "Current balance",
                                    "Annual interest rate",
                                    "Monthly payment",
                                    "Extra monthly payment",
                                ]}
                            />

                            <div skullet-block="" className="h-11 rounded-lg" />
                        </>
                    )}
                </SectionContent>
            </Section>

            <p className="text-sm">
                Projection results and assumptions for this scenario
            </p>
        </div>
    );
};
