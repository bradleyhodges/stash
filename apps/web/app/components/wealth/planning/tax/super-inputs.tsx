import { FormGrid } from "../../forms/form-layout";
import { TaxCheck, TaxDetails, TaxNumber } from "./fields";
import type { TaxScenarioState } from "./use-scenario";

export function TaxSuperInputs({ state }: { state: TaxScenarioState }) {
    return (
        <TaxDetails title="Super contributions & offsets">
            <FormGrid>
                <TaxNumber
                    state={state}
                    field="employerSuperRate"
                    label="Employer super rate (%)"
                    max="100"
                    help="The standard guarantee is 12%. Use 0 for income without employer super."
                />
                <TaxNumber
                    state={state}
                    field="salarySacrifice"
                    label="Additional salary sacrifice to super (AUD/year)"
                    help="Excludes a bonus already selected for sacrifice. Included in HELP and MLS income."
                />
                <TaxNumber
                    state={state}
                    field="personalDeductibleSuper"
                    label="Deductible personal contributions (AUD/year)"
                    help="Requires an acknowledged notice of intent and eligibility to deduct. Included in HELP and MLS income."
                />
                <TaxNumber
                    state={state}
                    field="afterTaxSuper"
                    label="After-tax super contributions (AUD/year)"
                    help="Personal contributions for which you will not claim a deduction."
                />
                <TaxNumber
                    state={state}
                    field="carryForwardCap"
                    label="Eligible unused concessional cap (AUD)"
                    help="Enter verified unused amounts from the prior five years. Requires a total super balance below $500,000 at the previous 30 June."
                />
            </FormGrid>
            <TaxCheck
                state={state}
                field="capEmployerSuper"
                label="Employer applies the maximum super contribution base"
            />
            <TaxCheck
                state={state}
                field="governmentSuperEligible"
                label="I meet LISTO eligibility, including the employment/business income test and visa requirements"
            />
            <TaxCheck
                state={state}
                field="coContributionEligible"
                label="I meet co-contribution eligibility, including age, visa, balance, contribution-cap and 10% employment/business income tests"
            />
            <p className="text-sm leading-5 text-kumo-subtle">
                Government contributions go to your super fund. Eligibility is
                not determined from salary alone; check the official sources
                before enabling either option.
            </p>
            <FormGrid>
                <TaxNumber
                    state={state}
                    field="spouseSuperContribution"
                    label="Contributions to spouse’s super (AUD/year)"
                    help="Paid from your after-tax cash; not added to your own super balance."
                />
                <TaxNumber
                    state={state}
                    field="spouseContributionIncome"
                    label="Spouse income for contribution offset (AUD/year)"
                    help="Spouse assessable income plus reportable fringe benefits and reportable employer super."
                />
            </FormGrid>
            <TaxCheck
                state={state}
                field="spouseSuperOffsetEligible"
                label="We meet the spouse contribution offset eligibility requirements"
            />
        </TaxDetails>
    );
}
