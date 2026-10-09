"use client";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useId, useState } from "react";
import { useIncomeChoices, useIncomeCommand } from "@/lib/income/client";
import type {
    Employment,
    EmploymentInput,
    IncomeState,
    PayFrequency,
} from "@/lib/income/types";
import { CurrencyField } from "../wealth/common-fields";
import {
    EntryDialog,
    Field,
    FormGrid,
    FormSection,
    fieldNumber,
    fieldText,
    ListSelectField,
    MoneyField,
    NumberField,
    OptionalFields,
    SelectField,
    today,
} from "../wealth/form";
import { MoreIncomeChoices } from "./choices";

export const payFrequencies: Record<
    Exclude<PayFrequency, "x2m" | "4w">,
    string
> = {
    w: "weekly",
    "2w": "fortnightly",
    m: "monthly",
    "2m": "bi-monthly",
};
export const payFrequencyLabel = (frequency: PayFrequency) =>
    frequency === "x2m"
        ? "Twice a month"
        : frequency === "4w"
          ? "Every four weeks"
          : payFrequencies[frequency];
export const optionalNumber = (form: FormData, key: string) =>
    fieldText(form, key) === "" ? null : fieldNumber(form, key);
export const optionalText = (form: FormData, key: string) =>
    fieldText(form, key) || null;

export function AccountField({
    state,
    value,
}: {
    state: IncomeState;
    value?: string | null;
}) {
    const [selected, setSelected] = useState(value ?? "");
    return (
        <SelectField
            label="Receiving bank account"
            name="linkedAccountId"
            value={selected}
            onValueChange={(value) => setSelected(value)}
            help="Use an account in the same currency. Matching rules can restrict receipts to this account."
        >
            <option value="">Any account / not linked</option>
            {selected &&
                !state.accounts.some((account) => account.id === selected) && (
                    <option value={selected}>Current linked account</option>
                )}
            {state.accounts.map((account) => (
                <option
                    value={account.id}
                    key={`${account.connectionId}:${account.id}`}
                >
                    {account.name} · {account.currency}
                </option>
            ))}
        </SelectField>
    );
}

export function EmploymentForm({
    state: initialState,
    employment,
}: {
    state: IncomeState;
    employment?: Employment;
}) {
    const checkboxId = useId();
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const save = useIncomeCommand();
    const employer =
        employment?.employer ??
        state.employers.find((row) => row.id === employment?.employerId);
    return (
        <EntryDialog
            title={employment ? "Edit employment" : "Add employment"}
            trigger={
                employment ? <Button variant="ghost">Edit</Button> : undefined
            }
            onSubmit={async (form, requestId) => {
                const input: EmploymentInput = {
                    employer: {
                        ...(employer ? { id: employer.id } : {}),
                        legalName: fieldText(form, "legalName"),
                        abn:
                            optionalText(form, "abn")?.replaceAll(/\s/g, "") ??
                            null,
                        domain: optionalText(form, "domain"),
                    },
                    type: fieldText(form, "type") as EmploymentInput["type"],
                    status: fieldText(
                        form,
                        "status",
                    ) as EmploymentInput["status"],
                    startDate: fieldText(form, "startDate"),
                    resignDate: optionalText(form, "resignDate"),
                    endDate: optionalText(form, "endDate"),
                    annualSalary: optionalNumber(form, "annualSalary"),
                    netPay: optionalNumber(form, "netPay"),
                    currency: fieldText(form, "currency"),
                    payFrequency: fieldText(
                        form,
                        "payFrequency",
                    ) as PayFrequency,
                    payDayOfWeek: optionalNumber(form, "payDayOfWeek"),
                    payDayOfMonth: optionalNumber(form, "payDayOfMonth"),
                    secondPayDayOfMonth: optionalNumber(
                        form,
                        "secondPayDayOfMonth",
                    ),
                    annualBonusAmount: optionalNumber(
                        form,
                        "annualBonusAmount",
                    ),
                    annualBonusPercent: optionalNumber(
                        form,
                        "annualBonusPercent",
                    ),
                    bonusFrequency: optionalText(
                        form,
                        "bonusFrequency",
                    ) as EmploymentInput["bonusFrequency"],
                    superPercent: optionalNumber(form, "superPercent"),
                    claimTaxFreeThreshold:
                        form.get("claimTaxFreeThreshold") === "on",
                    linkedAccountId: optionalText(form, "linkedAccountId"),
                };
                await save(
                    employment
                        ? {
                              action: "employment.update",
                              id: employment.id,
                              employment: input,
                              requestId,
                          }
                        : {
                              action: "employment.create",
                              employment: input,
                              requestId,
                          },
                );
            }}
        >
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
                            items={Object.entries({
                                ...payFrequencies,
                                ...(employment &&
                                !(employment.payFrequency in payFrequencies)
                                    ? {
                                          [employment.payFrequency]:
                                              payFrequencyLabel(
                                                  employment.payFrequency,
                                              ),
                                      }
                                    : {}),
                            }).map(([value, label]) => ({
                                label,
                                value,
                            }))}
                            className="w-fit rounded-s-none text-muted-foreground shadow-none hover:text-foreground"
                        />
                    </MoneyField>
                </FormGrid>

                <AccountField
                    state={state}
                    value={employment?.linkedAccountId}
                />
                <MoreIncomeChoices choices={choices} />
            </FormSection>

            <OptionalFields title="Additional details">
                <FormGrid>
                    <SelectField
                        name="payDayOfWeek"
                        label="Pay weekday"
                        defaultValue={employment?.payDayOfWeek ?? ""}
                    >
                        <option value="">Not set</option>
                        {[
                            "Monday",
                            "Tuesday",
                            "Wednesday",
                            "Thursday",
                            "Friday",
                            "Saturday",
                            "Sunday",
                        ].map((day, i) => (
                            <option key={day} value={i}>
                                {day}
                            </option>
                        ))}
                    </SelectField>
                    <NumberField
                        name="payDayOfMonth"
                        label="Pay day of month"
                        min="1"
                        max="31"
                        decimals={0}
                        defaultValue={employment?.payDayOfMonth ?? ""}
                    />
                </FormGrid>
                <NumberField
                    name="secondPayDayOfMonth"
                    label="Second monthly pay day"
                    min="1"
                    max="31"
                    decimals={0}
                    defaultValue={employment?.secondPayDayOfMonth ?? ""}
                    hint="For twice-monthly pay, such as the 15th and 30th."
                />
                <FormGrid>
                    <MoneyField
                        name="annualBonusAmount"
                        label="Bonus amount"
                        required={false}
                        defaultValue={employment?.annualBonusAmount ?? ""}
                    />
                    <SelectField
                        name="bonusFrequency"
                        label="Bonus frequency"
                        defaultValue={employment?.bonusFrequency ?? ""}
                    >
                        <option value="">Not set</option>
                        {Object.entries({
                            annum: "Annually",
                            month: "Monthly",
                            fortnight: "Fortnightly",
                            week: "Weekly",
                            day: "Daily",
                            percent: "Percentage",
                        }).map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </SelectField>
                </FormGrid>
                <FormGrid>
                    <NumberField
                        name="annualBonusPercent"
                        label="Bonus (%)"
                        suffix="%"
                        min="0"
                        max="100"
                        defaultValue={employment?.annualBonusPercent ?? ""}
                    />
                    <NumberField
                        name="superPercent"
                        label="Employer super (%)"
                        suffix="%"
                        min="0"
                        max="100"
                        defaultValue={
                            employment ? (employment.superPercent ?? "") : 12
                        }
                    />
                </FormGrid>
                <label
                    htmlFor={`${checkboxId}-1`}
                    className="flex items-center gap-2 text-sm"
                >
                    <Checkbox
                        id={`${checkboxId}-1`}
                        name="claimTaxFreeThreshold"
                        defaultChecked={
                            employment?.claimTaxFreeThreshold ?? true
                        }
                    />
                    Claim the tax-free threshold with this employer
                </label>
                <FormGrid>
                    <Field
                        name="abn"
                        label="Employer ABN"
                        maxLength={20}
                        defaultValue={employer?.abn ?? ""}
                    />
                    <Field
                        name="domain"
                        label="Employer website domain"
                        maxLength={253}
                        placeholder="example.com.au"
                        defaultValue={employer?.domain ?? ""}
                    />
                </FormGrid>
                <FormGrid>
                    <Field
                        name="resignDate"
                        label="Resignation date"
                        type="date"
                        defaultValue={employment?.resignDate ?? ""}
                    />
                    <Field
                        name="endDate"
                        label="Employment end date"
                        type="date"
                        defaultValue={employment?.endDate ?? ""}
                    />
                </FormGrid>
            </OptionalFields>
        </EntryDialog>
    );
}
