"use client";
import type { ComponentProps } from "react";
import type { Frequency } from "@/lib/wealth/types";
import { MoneyField } from "./number-field";
import { ListSelectField, SelectField } from "./select-field";

export const FREQUENCIES: { value: Frequency; label: string }[] = [
    { value: "week", label: "Weekly" },
    { value: "fortnight", label: "Fortnightly" },
    { value: "month", label: "Monthly" },
    { value: "two-months", label: "Every two months" },
    { value: "quarter", label: "Quarterly" },
    { value: "year", label: "Yearly" },
];

export function FrequencyField({ value = "month" }: { value?: Frequency }) {
    return (
        <SelectField name="frequency" label="Frequency" defaultValue={value}>
            {FREQUENCIES.map((item) => (
                <option key={item.value} value={item.value}>
                    {item.label}
                </option>
            ))}
        </SelectField>
    );
}

/** Keep the payment amount and its period together while preserving both form values. */
export function RecurringAmount({
    frequency = "month",
    frequencyName = "frequency",
    frequencyValue,
    onFrequencyChange,
    ...props
}: ComponentProps<typeof MoneyField> & {
    frequency?: Frequency;
    frequencyName?: string;
    frequencyValue?: string;
    onFrequencyChange?: (value: string) => void;
}) {
    return (
        <MoneyField {...props}>
            <ListSelectField
                name={frequencyName}
                label={`${props.label} frequency`}
                showLabel={false}
                defaultValue={frequency}
                value={frequencyValue}
                onValueChange={(value) => onFrequencyChange?.(value ?? "month")}
                items={FREQUENCIES}
                className="text-base! text-black"
            />
        </MoneyField>
    );
}
