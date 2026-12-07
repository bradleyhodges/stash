import type { JSX } from "react";
import type { SeniorStatus } from "@/lib/finance/tax-planning";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { TaxCheck, TaxDetails, TaxNumber } from "./fields";
import type { TaxScenarioState } from "./use-scenario";

export const TaxHouseholdInputs = ({
    state,
}: {
    state: TaxScenarioState;
}): JSX.Element => {
    const { input, update } = state;

    return (
        <TaxDetails title="Medicare, household & senior offset">
            <TaxCheck
                state={state}
                field="hasSpouse"
                label="I have a spouse or de facto partner for the full year"
            />

            {input.hasSpouse && (
                <>
                    <TaxCheck
                        state={state}
                        field="spouseSeniorEligible"
                        label="My spouse is entitled to the senior Medicare threshold"
                    />

                    <TaxCheck
                        state={state}
                        field="spouseMedicareExempt"
                        label="My spouse is exempt from Medicare for the full year"
                    />
                </>
            )}

            {input.category === "working-holiday" && (
                <TaxCheck
                    state={state}
                    field="workingHolidayResident"
                    label="I am a tax resident liable for Medicare while on a working holiday visa"
                />
            )}

            <FormGrid>
                {input.hasSpouse && (
                    <>
                        <TaxNumber
                            state={state}
                            field="spouseTaxableIncome"
                            label="Spouse taxable income (AUD/year)"
                            help="Used for the Medicare family reduction."
                        />

                        <TaxNumber
                            state={state}
                            field="spouseMlsIncome"
                            label="Spouse income for Medicare surcharge (AUD/year)"
                            help="Taxable income plus relevant fringe benefits, reportable super, investment losses and exempt foreign employment income."
                        />
                    </>
                )}

                <TaxNumber
                    state={state}
                    field="dependentChildren"
                    label="Eligible dependent children"
                    step="1"
                    max="30"
                    help="Use children eligible for Medicare family thresholds; a sole parent needs FTB eligibility for the levy reduction."
                />

                <TaxNumber
                    state={state}
                    field="hospitalCoverDays"
                    label="Days with appropriate hospital cover"
                    step="1"
                    max="365"
                    help="Count covered days that would otherwise attract MLS, excluding full Medicare exemption days. Extras cover alone does not qualify."
                />

                <TaxNumber
                    state={state}
                    field="medicareExemptionDays"
                    label="Full Medicare exemption days"
                    step="1"
                    max="365"
                    help="Enter only days you qualify for a full exemption, accounting for your dependants."
                />

                <TaxNumber
                    state={state}
                    field="medicareHalfExemptionDays"
                    label="Half Medicare exemption days"
                    step="1"
                    max="365"
                />

                <SelectField
                    label="Confirmed SAPTO eligibility"
                    value={input.seniorStatus}
                    onValueChange={(value) =>
                        update("seniorStatus", value as SeniorStatus)
                    }
                >
                    <option value="none">Not eligible</option>

                    <option value="single">Eligible · single</option>

                    <option value="couple">
                        Eligible · couple living together
                    </option>

                    <option value="illness-separated">
                        Eligible · couple separated by illness
                    </option>
                </SelectField>

                {input.seniorStatus !== "none" && input.hasSpouse && (
                    <>
                        <TaxCheck
                            state={state}
                            field="calculateSeniorTransfer"
                            label="Calculate the eligible transfer of my spouse's unused SAPTO"
                        />

                        <TaxNumber
                            state={state}
                            field="spouseRebateIncome"
                            label="Spouse rebate income (AUD/year)"
                            help="Used to check combined SAPTO eligibility. Include the required income-test adjustments."
                        />

                        {input.calculateSeniorTransfer ? (
                            <TaxNumber
                                state={state}
                                field="spouseExemptPensionIncome"
                                label="Spouse exempt pensions for SAPTO transfer (AUD/year)"
                                help="Qualifying exempt disability support, carer, invalidity service and partner service pensions must be included when calculating a transfer. Confirm your spouse's SAPTO eligibility above."
                            />
                        ) : (
                            <TaxNumber
                                state={state}
                                field="transferredSeniorOffset"
                                label="Verified unused SAPTO base transferred from spouse (AUD)"
                                help="Enter a confirmed transferable base, not the final offset. The transfer also changes your phase-out threshold."
                            />
                        )}
                    </>
                )}
            </FormGrid>
        </TaxDetails>
    );
};
