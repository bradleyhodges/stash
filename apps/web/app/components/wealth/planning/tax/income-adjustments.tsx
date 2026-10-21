import { FormGrid } from "../../forms/form-layout";
import { TaxCheck, TaxDetails, TaxNumber } from "./fields";
import type { TaxScenarioState } from "./use-scenario";

export function TaxIncomeAdjustments({ state }: { state: TaxScenarioState }) {
    return (
        <>
            <TaxDetails title="Deductions & other income">
                <TaxCheck
                    state={state}
                    field="useStandardDeduction"
                    label="Apply the 2026–27 standard work deduction where eligible"
                />
                <p className="text-kumo-subtle text-sm leading-5">
                    For resident labour income, eligible work deductions are
                    topped up to the lesser of $1,000 or assessable labour
                    income. This does not apply in 2025–26. Union/professional
                    fees and eligible income protection premiums can be entered
                    separately under other deductions.
                </p>
                <FormGrid>
                    <TaxNumber
                        state={state}
                        field="otherEmploymentIncome"
                        label="Other employment income (AUD/year)"
                        help="Combine all jobs for annual tax. Not claiming the tax-free threshold at a second job changes withholding, not your annual tax-free threshold. Employer super for this income is not included."
                    />
                    <TaxNumber
                        state={state}
                        field="workDeductions"
                        label="Work-related deductions (AUD/year)"
                        help="Actual eligible work expenses including work travel and depreciation. Exclude union/professional fees and eligible income protection premiums; enter those under other deductions. The standard deduction only tops up this amount."
                    />
                    <TaxNumber
                        state={state}
                        field="otherDeductions"
                        label="Other tax deductions (AUD/year)"
                        help="Exclude super, rental and investment expenses entered separately."
                    />
                    <TaxNumber
                        state={state}
                        field="interest"
                        label="Interest income (AUD/year)"
                    />
                    <TaxNumber
                        state={state}
                        field="dividends"
                        label="Cash dividends (AUD/year)"
                        help="Exclude franking credits; these are added separately to taxable income."
                    />
                    <TaxNumber
                        state={state}
                        field="frankingCredits"
                        label="Eligible franking credits (AUD/year)"
                        help="Only enter credits you can claim, including satisfaction of the holding-period rules. These may be refundable."
                    />
                    <TaxNumber
                        state={state}
                        field="investmentExpenses"
                        label="Financial investment deductions (AUD/year)"
                        help="Eligible costs of earning interest and dividends. Net investment losses are added back for income tests."
                    />
                    <TaxNumber
                        state={state}
                        field="netCapitalGains"
                        label="Net taxable capital gains (AUD/year)"
                        help="After eligible capital losses and discounts. Gains affect tax but are not treated as extra cash income or sale proceeds."
                    />
                    <TaxNumber
                        state={state}
                        field="rentalIncome"
                        label="Rental income (AUD/year)"
                    />
                    <TaxNumber
                        state={state}
                        field="rentalExpenses"
                        label="Deductible rental cash expenses (AUD/year)"
                        help="Eligible cash costs. Exclude depreciation and capital works claimed separately. Net rental losses are added back for income tests."
                    />
                    <TaxNumber
                        state={state}
                        field="rentalNonCashDeductions"
                        label="Rental depreciation & capital works (AUD/year)"
                        help="Eligible non-cash deductions reduce taxable income without reducing the cash total. Use your verified depreciation schedule."
                    />
                    <TaxNumber
                        state={state}
                        field="businessIncome"
                        label="Business receipts excluding GST (AUD/year)"
                    />
                    <TaxNumber
                        state={state}
                        field="businessExpenses"
                        label="Business expenses excluding GST (AUD/year)"
                    />
                    <TaxNumber
                        state={state}
                        field="businessLossApplied"
                        label="Allowable business loss against other income (AUD/year)"
                        help="Enter only a loss permitted under non-commercial loss rules. Deferred losses are not automatically deductible."
                    />
                    <TaxNumber
                        state={state}
                        field="otherTaxableIncome"
                        label="Other taxable cash income (AUD/year)"
                        help="For example, taxable pensions. Foreign tax credits must be entered as a verified offset below."
                    />
                    <TaxNumber
                        state={state}
                        field="exemptForeignIncome"
                        label="Exempt foreign employment income (AUD/year)"
                        help="A non-zero amount pauses this estimate: exempt foreign employment can change the tax rate on other income and needs a separate assessment."
                    />
                </FormGrid>
            </TaxDetails>
            <TaxDetails title="Salary packaging, novated lease & fringe benefits">
                <p className="text-kumo-subtle text-sm leading-5">
                    Use the annual amounts from your employer or lease provider.
                    The quote should already account for FBT, GST, employee
                    contributions and any electric-car or not-for-profit
                    exemption.
                </p>
                <FormGrid>
                    <TaxNumber
                        state={state}
                        field="otherSalarySacrifice"
                        label="Other pre-tax salary packaging (AUD/year)"
                        help="Exclude super and lease deductions entered elsewhere. Does not change employer super in this estimate."
                    />
                    <TaxNumber
                        state={state}
                        field="leasePreTax"
                        label="Lease deduction before tax (AUD/year)"
                    />
                    <TaxNumber
                        state={state}
                        field="leasePostTax"
                        label="Lease deduction after tax (AUD/year)"
                    />
                    <TaxNumber
                        state={state}
                        field="reportableFringeBenefits"
                        label="Reportable fringe benefits (AUD/year)"
                        help="Grossed-up amount from your income statement, including a reportable electric-car benefit. Exclude benefits from an exempt employer entered alongside."
                    />
                    <TaxNumber
                        state={state}
                        field="exemptEmployerFringeBenefits"
                        label="Reportable benefits from an exempt employer (AUD/year)"
                        help="Grossed-up amount from an eligible section 57A employer. Adjusted-income tests use 53%; HELP and MLS use the full amount."
                    />
                </FormGrid>
            </TaxDetails>
            <TaxDetails title="Other offsets & tax already paid">
                <FormGrid>
                    <TaxNumber
                        state={state}
                        field="otherNonRefundableOffsets"
                        label="Other verified non-refundable offsets (AUD/year)"
                        help="Enter the allowable amount after any income limit. Exclude foreign income tax offsets entered separately; these offsets cannot reduce ordinary income tax below zero."
                    />
                    <TaxNumber
                        state={state}
                        field="foreignTaxOffset"
                        label="Verified foreign income tax offset (AUD/year)"
                        help="Enter the allowable amount after applying the foreign income tax offset limit. It can reduce income tax and Medicare levies, but not HELP or create a refund."
                    />
                    <TaxNumber
                        state={state}
                        field="otherRefundableOffsets"
                        label="Other verified refundable offsets (AUD/year)"
                        help="Exclude franking credits entered above."
                    />
                    <TaxNumber
                        state={state}
                        field="annualTaxPaid"
                        label="Tax withheld and instalments for the year (AUD)"
                        help="Enter the actual or projected full-year amount to compare with annual liability. This is not calculated from payroll tables."
                    />
                </FormGrid>
            </TaxDetails>
        </>
    );
}
