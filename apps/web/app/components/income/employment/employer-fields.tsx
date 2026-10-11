import type { Employment } from "@/lib/income/types";
import { CurrencyField } from "../../wealth/forms/currency-field";
import { Field } from "../../wealth/forms/field";
import { FormGrid, FormSection } from "../../wealth/forms/form-layout";
import { SelectField } from "../../wealth/forms/select-field";
import { today } from "../../wealth/forms/values";
export function EmployerFields({
    employment,
    employer,
}: {
    employment?: Employment;
    employer?: Employment["employer"];
}) {
    return (
        <FormSection title="Your employer">
            <Field
                name="legalName"
                label="Employer name"
                required
                maxLength={160}
                defaultValue={
                    employer?.legalName ?? employment?.employerName ?? ""
                }
            />
            <FormGrid>
                <SelectField
                    name="type"
                    label="Employment type"
                    defaultValue={employment?.type ?? "full"}
                >
                    {Object.entries({
                        full: "Full time",
                        part: "Part time",
                        casual: "Casual",
                        contractor: "Contractor",
                        subcontractor: "Subcontractor",
                        temp: "Temporary",
                        intern: "Intern",
                        other: "Other",
                    }).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </SelectField>
                <SelectField
                    name="status"
                    label="Status"
                    defaultValue={employment?.status ?? "employed"}
                >
                    {Object.entries({
                        employed: "Employed",
                        waiting_start: "Starting soon",
                        resigned: "Resigned",
                        terminated: "Ended",
                        long_leave: "Extended leave",
                        other: "Other",
                    }).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </SelectField>
            </FormGrid>
            <FormGrid>
                <Field
                    name="startDate"
                    label="Start date"
                    type="date"
                    required
                    defaultValue={employment?.startDate ?? today()}
                />
                <CurrencyField value={employment?.currency} />
            </FormGrid>
        </FormSection>
    );
}
