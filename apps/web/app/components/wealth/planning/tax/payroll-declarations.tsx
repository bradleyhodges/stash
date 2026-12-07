import type { JSX } from "react";
import type { PayrollInput } from "@/lib/finance/payroll";
import type { SeniorStatus } from "@/lib/finance/tax-planning";
import { FormGrid } from "../../forms/form-layout";
import { SelectField } from "../../forms/select-field";
import { PlanningCheck } from "../fields/check";
import { PlanningNumber } from "../fields/number";

export const PayrollDeclarations = ({
    input,
    update,
}: {
    input: PayrollInput;
    update: <K extends keyof PayrollInput>(
        key: K,
        value: PayrollInput[K],
    ) => void;
}): JSX.Element => {
    const resident = input.category === "resident";
    const whm = input.category === "working-holiday";

    return (
        <div className="space-y-5">
            <p className="text-sm text-kumo-subtle">
                These are the declarations given to this employer. They can
                differ from your final annual tax entitlements. No tax file
                number is collected.
            </p>

            <PlanningCheck
                label="TFN supplied, exempt, or application within the permitted period"
                checked={input.hasTaxFileNumber}
                onChange={(value) => update("hasTaxFileNumber", value)}
            />

            {whm && (
                <>
                    <PlanningCheck
                        label="Employer registered to employ working holiday makers"
                        checked={input.whmRegisteredEmployer}
                        onChange={(value) =>
                            update("whmRegisteredEmployer", value)
                        }
                    />

                    <PlanningNumber
                        label="This employer's taxable pay before this payment (AUD)"
                        value={input.whmPriorYearToDatePay}
                        required
                        onValueChange={(value) =>
                            update("whmPriorYearToDatePay", value)
                        }
                        help="Include payments since 1 July. Schedule 15 selects the rate using the total before this pay, including when this pay crosses a threshold."
                    />
                </>
            )}

            {input.hasTaxFileNumber && (
                <>
                    {resident && (
                        <PlanningCheck
                            label="Claim the tax-free threshold from this employer"
                            checked={input.claimTaxFreeThreshold}
                            onChange={(value) =>
                                update("claimTaxFreeThreshold", value)
                            }
                        />
                    )}

                    {!whm && (
                        <PlanningCheck
                            label="Study loan declared to this employer"
                            checked={input.hasStudyLoan}
                            onChange={(value) => update("hasStudyLoan", value)}
                        />
                    )}

                    {resident && input.claimTaxFreeThreshold && (
                        <>
                            <FormGrid>
                                <SelectField
                                    label="Declared Medicare levy exemption"
                                    value={input.medicareExemption}
                                    onValueChange={(value) =>
                                        update(
                                            "medicareExemption",
                                            value as PayrollInput["medicareExemption"],
                                        )
                                    }
                                >
                                    <option value="none">No exemption</option>

                                    <option value="half">Half exemption</option>

                                    <option value="full">Full exemption</option>
                                </SelectField>

                                <SelectField
                                    label="Declared senior or pensioner offset"
                                    value={input.seniorStatus}
                                    onValueChange={(value) =>
                                        update(
                                            "seniorStatus",
                                            value as SeniorStatus,
                                        )
                                    }
                                >
                                    <option value="none">
                                        Not claimed through payroll
                                    </option>

                                    <option value="single">
                                        Eligible, single
                                    </option>

                                    <option value="couple">
                                        Eligible, partnered
                                    </option>

                                    <option value="illness-separated">
                                        Eligible, illness-separated couple
                                    </option>
                                </SelectField>

                                <PlanningNumber
                                    label="Other declared tax offsets (AUD/year)"
                                    required
                                    value={input.declaredAnnualTaxOffset}
                                    onValueChange={(value) =>
                                        update("declaredAnnualTaxOffset", value)
                                    }
                                    help="Offsets on your withholding declaration, excluding SAPTO already included above. Annual deductions and franking credits do not automatically reduce payroll withholding."
                                />
                            </FormGrid>

                            {input.medicareExemption !== "full" && (
                                <>
                                    <PlanningCheck
                                        label="Eligible low-family-income Medicare variation declared"
                                        checked={input.medicareVariationClaimed}
                                        onChange={(value) =>
                                            update(
                                                "medicareVariationClaimed",
                                                value,
                                            )
                                        }
                                    />

                                    {input.medicareVariationClaimed && (
                                        <PlanningNumber
                                            label="Dependent children on Medicare declaration"
                                            required
                                            step="1"
                                            max="30"
                                            value={input.dependentChildren}
                                            onValueChange={(value) =>
                                                update(
                                                    "dependentChildren",
                                                    value,
                                                )
                                            }
                                        />
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {resident && input.hasStudyLoan && (
                        <PlanningCheck
                            label="Study-loan exemption for low family income declared on Medicare variation"
                            checked={input.studyLoanFamilyExemption}
                            onChange={(value) =>
                                update("studyLoanFamilyExemption", value)
                            }
                        />
                    )}
                </>
            )}

            <PlanningNumber
                label="Extra tax withheld each pay (AUD)"
                required
                value={input.extraWithholding}
                onValueChange={(value) => update("extraWithholding", value)}
                help="An agreed extra amount, including any adjustment for 53 weekly or 27 fortnightly payments."
            />
        </div>
    );
};
