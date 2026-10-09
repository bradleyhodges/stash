"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useState } from "react";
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
    MoneyField,
    OptionalFields,
    SelectField,
    today,
} from "../wealth/form";
import { MoreIncomeChoices } from "./choices";

export const payFrequencies: Record<PayFrequency, string> = {
    m: "Monthly",
    x2m: "Twice a month",
    "2m": "Every two months",
    w: "Weekly",
    "2w": "Fortnightly",
    "4w": "Every four weeks",
};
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
            onChange={(event) => setSelected(event.target.value)}
            hint="Use an account in the same currency. Matching rules can restrict receipts to this account."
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
    const choices = useIncomeChoices(initialState);
    const state = choices.state;
    const save = useIncomeCommand();
    const employer =
        employment?.employer ??
        state.employers.find((row) => row.id === employment?.employerId);
    return (
        <EntryDialog
            title={employment ? "Edit employment" : "Add employment"}
            description="Keep your pay and employer details together. Use matching rules to recognise deposits from this job."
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
            <FormSection
                title="Your employer"
                description="Start with the organisation you work for and your employment dates."
            >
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
                    <CurrencyField
                        value={employment?.currency}
                        hint="Three-letter currency code. Income totals are kept separate by currency."
                    />
                </FormGrid>
            </FormSection>
            <FormSection
                title="Regular pay"
                description="These are expected amounts. Actual deposits are tracked separately under Receipts."
            >
                <FormGrid>
                    <MoneyField
                        allowCents={false}
                        name="annualSalary"
                        label="Annual salary before tax"
                        required={false}
                        defaultValue={employment?.annualSalary ?? ""}
                        hint="Base pay excluding employer super and bonus."
                        help="Enter the annual base salary from your contract, before tax. Exclude employer superannuation and bonus payments, which have their own fields under Additional details."
                    />
                    <MoneyField
                        name="netPay"
                        label="Take-home pay per pay cycle"
                        required={false}
                        defaultValue={employment?.netPay ?? ""}
                        hint="The regular amount that reaches your account."
                        help="Use the net amount on a normal payslip for the pay cycle selected below. You can leave this blank if you are unsure and explore an estimate in Planning & tax."
                    />
                </FormGrid>
                <SelectField
                    name="payFrequency"
                    label="Pay cycle"
                    defaultValue={employment?.payFrequency ?? "2w"}
                >
                    {Object.entries(payFrequencies).map(([value, label]) => (
                        <option key={value} value={value}>
                            {label}
                        </option>
                    ))}
                </SelectField>
                <AccountField
                    state={state}
                    value={employment?.linkedAccountId}
                />
                <MoreIncomeChoices choices={choices} />
            </FormSection>
            <OptionalFields
                title="Additional details"
                description="Pay dates, bonus, superannuation and employer information. All optional."
            >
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
                    <Field
                        name="payDayOfMonth"
                        label="Pay day of month"
                        type="number"
                        min="1"
                        max="31"
                        step="1"
                        defaultValue={employment?.payDayOfMonth ?? ""}
                    />
                </FormGrid>
                <Field
                    name="secondPayDayOfMonth"
                    label="Second monthly pay day"
                    type="number"
                    min="1"
                    max="31"
                    step="1"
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
                    <Field
                        name="annualBonusPercent"
                        label="Bonus (%)"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        defaultValue={employment?.annualBonusPercent ?? ""}
                    />
                    <Field
                        name="superPercent"
                        label="Employer super (%)"
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        defaultValue={
                            employment ? (employment.superPercent ?? "") : 12
                        }
                    />
                </FormGrid>
                <label className="flex items-center gap-2 text-sm">
                    <input
                        name="claimTaxFreeThreshold"
                        type="checkbox"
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
