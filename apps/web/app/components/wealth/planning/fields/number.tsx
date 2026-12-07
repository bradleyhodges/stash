"use client";

import { maskitoTransform } from "@maskito/core";
import type { JSX } from "react";
import { type ComponentProps, useMemo, useState } from "react";
import { numberMask } from "@/lib/maskito";
import { NumberField } from "../../forms/number-field";

/** Retain decimal drafts and format monetary inputs in their scenario's currency. */
export const PlanningNumber = ({
    value,
    label,
    step,
    onValueChange,
    currency,
    ...props
}: Omit<
    ComponentProps<typeof NumberField>,
    "value" | "onChange" | "onValueChange"
> & {
    value: number;
    currency?: string;
    onValueChange: (value: number) => void;
}): JSX.Element => {
    const amountCurrency =
        currency ?? (label.includes("AUD") ? "AUD" : undefined);
    const prefix = useMemo(
        () =>
            amountCurrency
                ? new Intl.NumberFormat("en-AU", {
                      style: "currency",
                      currency: amountCurrency,
                  })
                      .formatToParts(0)
                      .find((part) => part.type === "currency")?.value
                : undefined,
        [amountCurrency],
    );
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
            prefix={prefix}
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
};
