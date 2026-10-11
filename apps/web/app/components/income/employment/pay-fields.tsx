import type { useIncomeChoices } from "@/lib/income/client";
import type { Employment } from "@/lib/income/types";
import { Field } from "../../wealth/forms/field";
import { FormGrid, FormSection } from "../../wealth/forms/form-layout";
import { MoneyField } from "../../wealth/forms/number-field";
import { ListSelectField } from "../../wealth/forms/select-field";
import { AccountField } from "../shared/account-field";
import { MoreIncomeChoices } from "../shared/choices";
import { payFrequencies } from "../shared/pay-frequency";
export function PayFields({
    employment,
    choices,
}: {
    employment?: Employment;
    choices: ReturnType<typeof useIncomeChoices>;
}) {
    const state = choices.state;
    return (
        <FormSection title="Regular pay">
            <FormGrid>
                <MoneyField
                    allowCents={false}
                    name="annualSalary"
                    label="Annual salary before tax"
                    required={false}
                    defaultValue={employment?.annualSalary ?? ""}
                    help="Enter the annual base salary from your contract, before tax. Exclude employer superannuation and bonus payments, which have their own fields under Additional details."
                />
                <MoneyField
                    name="netPay"
                    label="Take-home pay"
                    required={false}
                    defaultValue={employment?.netPay ?? ""}
                    help="Use the net amount on a normal payslip for the selected pay cycle. You can leave this blank if you are unsure and explore an estimate in Planning & tax."
                >
                    <ListSelectField
                        name="payFrequency"
                        label="Pay cycle"
                        showLabel={false}
                        defaultValue={employment?.payFrequency ?? "2w"}
                        items={Object.entries(payFrequencies).map(
                            ([value, label]) => ({ label, value }),
                        )}
                        className="w-fit rounded-s-none text-muted-foreground shadow-none hover:text-foreground"
                    />
                </MoneyField>
            </FormGrid>

            <Field
                name="nextPayDate"
                label="Next pay date"
                type="date"
                defaultValue={employment?.nextPayDate ?? ""}
                hint="Anchors your pay cycle in the bills calendar. For twice-monthly pay, set both pay days under Additional details. Take-home pay automatically flows into Budget."
            />
            <AccountField state={state} value={employment?.linkedAccountId} />
            <MoreIncomeChoices choices={choices} />
        </FormSection>
    );
}
