import type { ReactNode } from "react";
import type { TaxYear } from "@/lib/finance/tax";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";
import type { TaxScenarioState } from "./use-scenario";

export function TaxInputs({
    state,
    heading,
}: {
    state: TaxScenarioState;
    heading: ReactNode;
}) {
    const { input, update } = state;
    return (
        <Section>
            <SectionHeader>{heading}</SectionHeader>
            <SectionContent>
                <FormGrid>
                    <SelectField
                        label="Financial year"
                        value={input.year}
                        onValueChange={(value) =>
                            update("year", value as TaxYear)
                        }
                    >
                        <option value="2026-27">
                            2026–27 · current enacted rules
                        </option>
                        <option value="2025-26">2025–26</option>
                    </SelectField>
                    <PlanningNumber
                        label="Annual salary (AUD)"
                        value={input.salary}
                        onValueChange={(value) => update("salary", value)}
                        help="Before salary sacrifice. Choose below whether employer super is included."
                    />
                    <PlanningNumber
                        label="Annual cash bonus (AUD)"
                        value={input.bonus}
                        onValueChange={(value) => update("bonus", value)}
                        help="Bonus is outside the salary package and excludes any super paid on it."
                    />
                    <PlanningNumber
                        label="Salary sacrifice to super (AUD/year)"
                        help="Enter the annual amount of salary redirected to super before income tax. This is separate from compulsory employer super and reduces cash pay in this scenario."
                        value={input.salarySacrifice}
                        onValueChange={(value) =>
                            update("salarySacrifice", value)
                        }
                    />
                </FormGrid>
                <div className="grid gap-3 sm:grid-cols-2">
                    <PlanningCheck
                        label="Salary includes 12% employer super"
                        checked={input.salaryIncludesSuper}
                        onChange={(value) =>
                            update("salaryIncludesSuper", value)
                        }
                    />
                    <PlanningCheck
                        label="Bonus counts as ordinary earnings for super"
                        checked={input.bonusIsOrdinaryEarnings}
                        onChange={(value) =>
                            update("bonusIsOrdinaryEarnings", value)
                        }
                    />
                    <PlanningCheck
                        label="I have a HELP debt"
                        checked={input.hasHelp}
                        onChange={(value) => update("hasHelp", value)}
                    />
                </div>
                {input.hasHelp && (
                    <div className="max-w-md">
                        <PlanningNumber
                            label="Repayable HELP debt for this year (AUD)"
                            value={input.repayableHelpDebt}
                            onValueChange={(value) =>
                                update("repayableHelpDebt", value)
                            }
                            hint="After relevant indexation and repayments. Salary sacrifice is added back to HELP repayment income."
                        />
                    </div>
                )}
            </SectionContent>
        </Section>
    );
}
