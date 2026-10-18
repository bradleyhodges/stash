"use client";

import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import { useState } from "react";
import type { Employment } from "@/lib/income/types";
import { Field } from "../../wealth/forms/field";
import { FormGrid } from "../../wealth/forms/form-layout";
import { ABNField, NumberField } from "../../wealth/forms/number-field";
import { OptionalFields } from "../../wealth/forms/optional-fields";
import { SelectField } from "../../wealth/forms/select-field";
import { today } from "../../wealth/forms/values";
import { employmentStatusMap } from "./employment-status";

const employmentTypeMap = {
    full: "Full time",
    part: "Part time",
    casual: "Casual",
    contractor: "Contractor",
    subcontractor: "Subcontractor",
    temp: "Temporary",
    intern: "Intern",
    self_employed: "Self-employed",
    other: "Other",
};

const FULL_TIME_HOURS_PER_WEEK = 38;
const FULL_TIME_DAYS_PER_WEEK = 5;
const WEEKS_PER_PERIOD = {
    week: 1,
    fortnight: 2,
    month: 52 / 12,
} as const;

/** Share of a 38-hour week. A day is 7.6 hours, and a month is 52/12 weeks. */
function proRataPercent(
    figure: number,
    unit: "hour" | "day",
    period: "week" | "fortnight" | "month",
): number {
    const fullTime =
        (unit === "hour" ? FULL_TIME_HOURS_PER_WEEK : FULL_TIME_DAYS_PER_WEEK) *
        WEEKS_PER_PERIOD[period];

    return (figure / fullTime) * 100;
}

function formatProRataPercent(percent: number): string {
    const rounded = Math.round(percent * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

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
    const [employmentType, setEmploymentType] = useState<Employment["type"]>(
        employment?.type ?? "full",
    );
    const [proRataCasualFigure, setProRataCasualFigure] = useState<
        number | null
    >(
        // TODO: Implement this in the database and API
        // employment?.proRataCasualHours ?? 38
        38,
    );
    const [proRataCasualUnit, setProRataCasualUnit] = useState<
        "hour" | "day" | null
    >(
        // TODO: Implement this in the database and API
        // employment?.proRataCasualUnit ?? 38
        "hour",
    );
    const [proRataCasualPeriod, setProRataCasualPeriod] = useState<
        "week" | "fortnight" | "month" | null
    >(
        // TODO: Implement this in the database and API
        // employment?.proRataCasualPeriod ?? "week"
        "fortnight",
    );
    const proRataShare =
        proRataCasualFigure && proRataCasualUnit && proRataCasualPeriod
            ? proRataPercent(
                  proRataCasualFigure,
                  proRataCasualUnit,
                  proRataCasualPeriod,
              )
            : null;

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
                    value={employmentType}
                    required
                    onValueChange={(value) =>
                        setEmploymentType(value as Employment["type"])
                    }
                >
                    {Object.entries(employmentTypeMap).map(([value, label]) => (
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

            <FormGrid
                className={cn(
                    employmentStatus === "resigned" &&
                        "grid-cols-1 md:grid-cols-3",
                )}
            >
                <Field
                    name="startDate"
                    label="Start date"
                    type="date"
                    required
                    defaultValue={employment?.startDate ?? today()}
                />

                {["resigned", "ended", "other"].includes(
                    employmentStatus ?? "",
                ) && (
                    <Field
                        name="resignDate"
                        label="Resignation date"
                        type="date"
                        defaultValue={employment?.resignDate ?? ""}
                        required={employmentStatus === "resigned"}
                    />
                )}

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

            {!["full"].includes(employmentType) && (
                <div className="flex flex-col items-start justify-end gap-1">
                    <span className="flex flex-row items-center gap-0.5 font-semibold text-[#32373d] text-sm">
                        Pro-rata / part-time hours
                        {!["part"].includes(employmentType) && (
                            <Badge
                                variant="secondary"
                                className="text-gray-500"
                            >
                                Optional
                            </Badge>
                        )}
                    </span>

                    <FormGrid
                        className={cn(
                            "flex! w-fit grow-0 flex-row items-center gap-1",
                            "peer z-5 h-[37px]! min-w-0 rounded-md border border-input bg-gray-100 align-middle! text-base tabular-nums shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
                        )}
                    >
                        <NumberField
                            name="proRataCasualHours"
                            label="Hours"
                            showLabel={false}
                            value={proRataCasualFigure ?? ""}
                            onValueChange={(value) =>
                                setProRataCasualFigure(Number(value) ?? 0)
                            }
                            required={["part"].includes(employmentType)}
                            rejectClassNames={true}
                            className="h-8.75! max-w-20 rounded-r-none! border-0! bg-white! normal-nums shadow-none!"
                            decimals={1}
                            min={0}
                            max={558}
                            forcedPrecision={1}
                        />
                        <SelectField
                            name="proRataCasualUnit"
                            label="Unit"
                            showLabel={false}
                            value={proRataCasualUnit}
                            onValueChange={(value) =>
                                setProRataCasualUnit(
                                    value as "hour" | "day" | null,
                                )
                            }
                            required={["part"].includes(employmentType)}
                            rejectClassNames={true}
                            className="h-8.75! rounded-none! border-0! bg-white! font-medium! shadow-none!"
                            triggerContainerClassName="h-8.75!"
                        >
                            <option value="hour">hours</option>
                            <option value="day">days</option>
                        </SelectField>

                        <span className="px-2 font-semibold text-kumo-subtle text-sm">
                            per
                        </span>

                        <SelectField
                            name="proRataCasualPeriod"
                            label="Period"
                            showLabel={false}
                            value={proRataCasualPeriod}
                            onValueChange={(value) =>
                                setProRataCasualPeriod(
                                    value as
                                        | "week"
                                        | "fortnight"
                                        | "month"
                                        | null,
                                )
                            }
                            required={["part"].includes(employmentType)}
                            rejectClassNames={true}
                            className="h-8.75! rounded-l-none! border-0! bg-white! font-medium! shadow-none!"
                            triggerContainerClassName="h-8.75!"
                        >
                            <option value="week">week</option>
                            <option value="fortnight">fortnight</option>
                            <option value="month">month</option>
                        </SelectField>
                    </FormGrid>

                    {proRataCasualFigure &&
                        proRataCasualUnit &&
                        proRataCasualPeriod && (
                            <span className="mt-0.5 text-kumo-subtle text-xs">
                                You work {proRataCasualFigure}{" "}
                                {proRataCasualUnit}
                                {proRataCasualFigure === 1 ? "" : "s"} per{" "}
                                {proRataCasualPeriod}
                                {proRataShare !== null && (
                                    <>
                                        , or{" "}
                                        {formatProRataPercent(proRataShare)}%
                                        pro-rata
                                    </>
                                )}
                            </span>
                        )}
                </div>
            )}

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
