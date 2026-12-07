import { Button } from "@repo/design-system/components/button";
import type { JSX, ReactNode } from "react";
import type { TaxYear } from "@/lib/finance/tax";
import type {
    BonusPeriod,
    IncomePeriod,
    TaxCategory,
} from "@/lib/finance/tax-planning";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { Section, SectionContent, SectionHeader } from "../../shared/section";
import { TaxCheck, TaxDetails, TaxNumber } from "./fields";
import { TaxHouseholdInputs } from "./household-inputs";
import { TaxIncomeAdjustments } from "./income-adjustments";
import { TaxOvertimeInputs } from "./overtime-inputs";
import { TaxSuperInputs } from "./super-inputs";
import type { TaxScenarioState } from "./use-scenario";

export const TaxInputs = ({
    state,
    heading,
}: {
    state: TaxScenarioState;
    heading: ReactNode;
}): JSX.Element => {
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

                    <SelectField
                        label="Tax category"
                        value={input.category}
                        onValueChange={(value) =>
                            update("category", value as TaxCategory)
                        }
                    >
                        <option value="resident">Australian resident</option>

                        <option value="foreign-resident">
                            Foreign resident
                        </option>

                        <option value="working-holiday">
                            Working holiday maker
                        </option>
                    </SelectField>

                    <TaxNumber
                        state={state}
                        field="salary"
                        label="Salary or pay rate (AUD)"
                        help="Before salary sacrifice. Enter your full-time rate if using a part-time percentage below."
                    />

                    <SelectField
                        label="Pay period"
                        value={input.period}
                        onValueChange={(value) =>
                            update("period", value as IncomePeriod)
                        }
                    >
                        <option value="annual">Annually</option>

                        <option value="monthly">Monthly</option>

                        <option value="fortnightly">Fortnightly</option>

                        <option value="weekly">Weekly</option>

                        <option value="daily">Daily</option>

                        <option value="hourly">Hourly</option>
                    </SelectField>
                </FormGrid>

                <TaxCheck
                    state={state}
                    field="salaryIncludesSuper"
                    label="Salary includes employer super"
                />

                <TaxCheck
                    state={state}
                    field="hasHelp"
                    label="I have a HELP, VSL, SSL, TSL or other study loan"
                />

                {input.hasHelp && (
                    <TaxNumber
                        state={state}
                        field="helpDebt"
                        label="Outstanding repayable study debt (AUD)"
                        help="Use your current ATO balance after any debt reduction. Repayment is capped at this amount."
                    />
                )}

                <TaxDetails title="Working hours, part-time pay & leave">
                    <FormGrid>
                        <TaxNumber
                            state={state}
                            field="weeksPerYear"
                            label="Paid weeks per year"
                            max="53"
                            help="Used for weekly, fortnightly, daily and hourly rates and summary averages. Use 53 for an extra weekly payday."
                        />

                        <TaxNumber
                            state={state}
                            field="hoursPerWeek"
                            label="Full-time hours per week"
                            max="168"
                        />

                        <TaxNumber
                            state={state}
                            field="daysPerWeek"
                            label="Working days per week"
                            max="7"
                        />

                        <TaxNumber
                            state={state}
                            field="workFraction"
                            label="Part-time proportion (%)"
                            max="100"
                            help="100% keeps the entered rate. 50% halves a full-time rate; use 100% if the pay entered is already part-time."
                        />

                        <TaxNumber
                            state={state}
                            field="purchasedLeaveWeeks"
                            label="Purchased unpaid leave (weeks)"
                            max="53"
                            help="Reduces base salary and related employer super. Existing paid annual leave does not belong here."
                        />
                    </FormGrid>
                </TaxDetails>

                <TaxDetails title="Bonus, overtime & allowances">
                    <FormGrid>
                        <TaxNumber
                            state={state}
                            field="bonus"
                            label="Bonus amount (AUD)"
                        />

                        <SelectField
                            label="Bonus frequency"
                            value={input.bonusPeriod}
                            onValueChange={(value) =>
                                update("bonusPeriod", value as BonusPeriod)
                            }
                        >
                            <option value="annual">Once a year</option>

                            <option value="quarterly">Every quarter</option>

                            <option value="monthly">Every month</option>

                            <option value="fortnightly">Every fortnight</option>

                            <option value="weekly">Every week</option>
                        </SelectField>

                        <TaxNumber
                            state={state}
                            field="allowances"
                            label="Annual allowances (AUD)"
                        />
                    </FormGrid>

                    <TaxCheck
                        state={state}
                        field="bonusIncludesSuper"
                        label="Bonus includes employer super"
                    />

                    <TaxCheck
                        state={state}
                        field="bonusAttractsSuper"
                        label="Bonus attracts employer super"
                    />

                    <TaxCheck
                        state={state}
                        field="sacrificeBonus"
                        label="Salary sacrifice the cash bonus to super"
                    />

                    <TaxCheck
                        state={state}
                        field="allowancesTaxable"
                        label="Allowances are taxable"
                    />

                    <TaxCheck
                        state={state}
                        field="allowancesAttractSuper"
                        label="Allowances attract employer super"
                    />

                    <TaxOvertimeInputs state={state} />
                </TaxDetails>

                <TaxSuperInputs state={state} />

                <TaxIncomeAdjustments state={state} />

                <TaxHouseholdInputs state={state} />

                <Button type="button" variant="secondary" onClick={state.reset}>
                    Reset scenario
                </Button>
            </SectionContent>
        </Section>
    );
};
