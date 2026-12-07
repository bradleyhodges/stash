"use client";

import { Button } from "@repo/design-system/components/kumo/components/button";
import type { ReactElement } from "react";
import { useState } from "react";
import type { ReceiptPeriod } from "@/lib/income/receipt-view";
import { incomeReceiptQuerySchema } from "@/lib/income/schemas";
import { Field } from "../../wealth/forms/field";
import { SelectField } from "../../wealth/forms/select-field";
import { ValidatedForm } from "../../wealth/forms/validated-form";
import { fieldText } from "../../wealth/forms/values";

interface PeriodFiltersProps {
    period: ReceiptPeriod;
    dates: { from: string; to: string };
    provider: "bank" | "stripe";
    mode: "live" | "test";
    bankView: "receipts" | "debits";
    onBankViewChange: (value: "receipts" | "debits") => void;
    onPeriodChange: (value: ReceiptPeriod) => void;
    onProviderChange: (value: "bank" | "stripe") => void;
    onModeChange: (value: "live" | "test") => void;
    onDatesChange: (value: { from: string; to: string }) => void;
}

/** Controls receipt selection across date ranges, providers and Stripe modes. */
export const PeriodFilters = ({
    period,
    dates,
    provider,
    mode,
    bankView,
    onBankViewChange,
    onPeriodChange,
    onProviderChange,
    onModeChange,
    onDatesChange,
}: PeriodFiltersProps): ReactElement => {
    const [dateError, setDateError] = useState<string | null>(null);

    return (
        <>
            <div className="grid items-end gap-3 sm:grid-cols-3">
                <SelectField
                    label="Payment source"
                    value={provider}
                    onValueChange={(value) => {
                        onProviderChange(value as typeof provider);
                    }}
                >
                    <option value="bank">Bank feeds</option>

                    <option value="stripe">Stripe</option>
                </SelectField>

                <SelectField
                    label="Period"
                    value={period}
                    onValueChange={(value) => {
                        setDateError(null);
                        onPeriodChange(value as ReceiptPeriod);
                    }}
                >
                    <option value="month">This month</option>

                    <option value="previous-month">Last month</option>

                    <option value="90-days">Last 90 days</option>

                    <option value="custom">Custom dates</option>
                </SelectField>

                {provider === "stripe" && (
                    <SelectField
                        label="Stripe mode"
                        value={mode}
                        onValueChange={(value) => {
                            onModeChange(value as typeof mode);
                        }}
                        help="Live and test receipts are kept separate. Test receipts are simulated payments and do not contribute to live income."
                    >
                        <option value="live">Live payments</option>

                        <option value="test">Test payments</option>
                    </SelectField>
                )}

                {provider === "bank" && (
                    <SelectField
                        label="Bank transactions"
                        value={bankView}
                        onValueChange={(value) =>
                            onBankViewChange(value as typeof bankView)
                        }
                    >
                        <option value="receipts">
                            Deposits and matched reversals
                        </option>

                        <option value="debits">
                            Debits to review for reversals
                        </option>
                    </SelectField>
                )}
            </div>

            {period === "custom" && (
                <ValidatedForm
                    key={`${dates.from}:${dates.to}`}
                    className="space-y-2"
                    onChange={() => setDateError(null)}
                    onSubmit={(form) => {
                        const nextDates = {
                            from: fieldText(form, "from"),
                            to: fieldText(form, "to"),
                        };
                        const parsed = incomeReceiptQuerySchema.safeParse({
                            view: "receipts",
                            ...nextDates,
                            provider,
                            mode,
                        });
                        if (!parsed.success) {
                            setDateError(
                                parsed.error.issues[0]?.message ??
                                    "Choose valid start and end dates.",
                            );

                            return;
                        }
                        setDateError(null);
                        onDatesChange(nextDates);
                    }}
                >
                    <div className="grid items-end gap-3 sm:max-w-2xl sm:grid-cols-[1fr_1fr_auto]">
                        <Field
                            label="From"
                            name="from"
                            type="date"
                            required
                            defaultValue={dates.from}
                        />

                        <Field
                            label="To"
                            name="to"
                            type="date"
                            required
                            defaultValue={dates.to}
                        />

                        <Button type="submit" variant="secondary">
                            Apply dates
                        </Button>
                    </div>

                    {dateError && (
                        <p role="alert" className="text-sm text-destructive">
                            {dateError}
                        </p>
                    )}
                </ValidatedForm>
            )}
        </>
    );
};
