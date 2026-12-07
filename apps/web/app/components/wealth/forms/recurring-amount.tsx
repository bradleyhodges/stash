"use client";

import type { ComponentProps, JSX } from "react";
import type { Frequency } from "@/lib/wealth/types";
import { FREQUENCIES } from "./frequencies";
import { MoneyField } from "./number-field";
import { ListSelectField, SelectField } from "./select-field";

export { FREQUENCIES } from "./frequencies";

/** Keep the payment amount and its period together while preserving both form values. */
export const RecurringAmount = ({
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
}): JSX.Element => (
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

const _FrequencyField = ({ value = "month" }: { value?: Frequency }) => (
    <SelectField name="frequency" label="Frequency" defaultValue={value}>
        {FREQUENCIES.map((item) => (
            <option key={item.value} value={item.value}>
                {item.label}
            </option>
        ))}
    </SelectField>
);
