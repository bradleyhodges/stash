"use client";
import { maskitoTransform } from "@maskito/core";
import { type ComponentProps, useState } from "react";

import { numberMask } from "@/lib/maskito";

import { NumberField } from "../../forms/number-field";

export function PlanningNumber({
    value,
    label,
    step,
    onValueChange,
    ...props
}: Omit<
    ComponentProps<typeof NumberField>,
    "value" | "onChange" | "onValueChange"
> & {
    value: number;
    onValueChange: (value: number) => void;
}) {
    const decimals = String(step) === "1" ? 0 : 2;
    const grouped = String(step) !== "1";
    const [draft, setDraft] = useState<{ value: number; text: string } | null>(
        null,
    );
    // Keep the formatted draft (including a trailing decimal) while the model
    // receives numbers. External scenario changes still replace the display.
    const displayValue =
        draft && Object.is(draft.value, value)
            ? draft.text
            : Number.isFinite(value)
              ? maskitoTransform(String(value), numberMask(decimals, grouped))
              : "";

    return (
        <NumberField
            decimals={decimals}
            prefix={label.includes("AUD") ? "$" : undefined}
            suffix={label.endsWith("(%)") ? "%" : undefined}
            label={label.replace(/\s*\((AUD(?:\/year)?|%)\)$/, "")}
            grouped={grouped}
            min="0"
            max="1000000000000"
            inputMode="decimal"
            {...props}
            value={displayValue}
            onInput={(event) => {
                const text = event.currentTarget.value;
                const next =
                    text === "" ? Number.NaN : Number(text.replaceAll(",", ""));
                setDraft({ value: next, text });
                onValueChange(next);
            }}
        />
    );
}
