"use client";
import { Button } from "@repo/design-system/components/kumo/components/button";
import { useState } from "react";
import type { ReceiptPeriod } from "@/lib/income/receipt-view";
import { incomeReceiptQuerySchema } from "@/lib/income/schemas";
import { Field } from "../../wealth/forms/field";
import { SelectField } from "../../wealth/forms/select-field";
import { fieldText } from "../../wealth/forms/values";

interface PeriodFiltersProps {
    period: ReceiptPeriod;
    dates: { from: string; to: string };
    provider: "bank" | "stripe";
    mode: "live" | "test";
    onPeriodChange: (value: ReceiptPeriod) => void;
    onProviderChange: (value: "bank" | "stripe") => void;
    onModeChange: (value: "live" | "test") => void;
    onDatesChange: (value: { from: string; to: string }) => void;
}
export function PeriodFilters({
    period,
    dates,
    provider,
    mode,
    onPeriodChange,
    onProviderChange,
    onModeChange,
    onDatesChange,
}: PeriodFiltersProps) {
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
            </div>
            {period === "custom" && (
                <form
                    key={`${dates.from}:${dates.to}`}
                    className="space-y-2"
                    onChange={() => setDateError(null)}
                    onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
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
                        <p role="alert" className="text-destructive text-sm">
                            {dateError}
                        </p>
                    )}
                </form>
            )}
        </>
    );
}
