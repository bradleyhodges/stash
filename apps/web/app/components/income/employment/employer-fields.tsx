"use client";

import { useState } from "react";
import type { Employment } from "@/lib/income/types";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { ABNField } from "../../wealth/forms/number-field";
import { OptionalFields } from "../../wealth/forms/optional-fields";
import { SelectField } from "../../wealth/forms/select-field";
import { today } from "../../wealth/forms/values";
import { employmentStatusMap } from "./employment-status";

export function EmployerFields({
    employment,
    employer,
}: {
    employment?: Employment;
    employer?: Employment["employer"];
}) {
    const [employmentStatus, setEmploymentStatus] = useState<
        Employment["status"]
    >(employment?.status ?? "employed");

    return (
        <>
            <input
                type="hidden"
                name="currency"
                value={employment?.currency ?? "AUD"}
            />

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
                    required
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
                    defaultValue={employmentStatus}
                    required
                    onValueChange={(value) =>
                        setEmploymentStatus(value as Employment["status"])
                    }
                    items={Object.entries({
                        employed: "Employed",
                        waiting_start: "Starting soon",
                        resigned: "Resigned",
                        terminated: "Ended",
                        long_leave: "Extended leave",
                        other: "Other",
                    }).map(([value, label]) => {
                        const map =
                            employmentStatusMap[value as Employment["status"]];
                        const Icon = map?.icon;

                        return {
                            value,
                            label,
                            icon: (
                                <Icon className={map?.iconColour} stroke={2} />
                            ),
                        };
                    })}
                />
            </FormGrid>

            <FormGrid className="grid-cols-1 md:grid-cols-3">
                <Field
                    name="startDate"
                    label="Start date"
                    type="date"
                    required
                    defaultValue={employment?.startDate ?? today()}
                />

                <Field
                    name="resignDate"
                    label="Resignation date"
                    type="date"
                    defaultValue={employment?.resignDate ?? ""}
                    required={employmentStatus === "resigned"}
                />

                <Field
                    name="endDate"
                    label="End date"
                    type="date"
                    defaultValue={employment?.endDate ?? ""}
                    required={["terminated", "ended"].includes(
                        employmentStatus ?? "",
                    )}
                />
            </FormGrid>

            <OptionalFields title="Additional details" className="-mx-3">
                <FormGrid>
                    <ABNField
                        name="abn"
                        label="Employer ABN"
                        maxLength={20}
                        defaultValue={employer?.abn ?? ""}
                        className="normal-nums"
                    />

                    <Field
                        name="domain"
                        label="Employer website domain"
                        maxLength={253}
                        placeholder="example.com.au"
                        defaultValue={employer?.domain ?? ""}
                    />
                </FormGrid>
            </OptionalFields>
        </>
    );
}
