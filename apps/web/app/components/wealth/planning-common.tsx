"use client";
import { maskitoTransform } from "@maskito/core";
import { Checkbox } from "@repo/design-system/components/checkbox";

import type { ComponentProps } from "react";
import { useId, useState } from "react";
import { numberMask } from "@/lib/maskito";

export { PlanningChart } from "./planning-chart";

import { NumberField } from "./form";

/** Blank numeric controls remain blank and block a scenario instead of silently becoming zero. */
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

export function PlanningCheck({
    label,
    checked,
    onChange,
    disabled = false,
}: {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}) {
    const id = useId();
    return (
        <label
            htmlFor={id}
            className="flex items-start gap-3 text-sm leading-6"
        >
            <Checkbox
                id={id}
                aria-label={label}
                className="mt-1 size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-primary"
                checked={checked}
                disabled={disabled}
                onCheckedChange={(checked) => onChange(checked)}
            />
            <span>{label}</span>
        </label>
    );
}

/** Convert invalid user scenarios into a visible message; results are never substituted with zero. */
export function scenarioResult<T>(
    calculate: () => T,
): { result: T; error: null } | { result: null; error: string } {
    try {
        return { result: calculate(), error: null };
    } catch (failure) {
        return {
            result: null,
            error:
                failure instanceof Error
                    ? failure.message
                    : "Check your scenario inputs.",
        };
    }
}

export function PlanningError({ message }: { message: string | null }) {
    return message ? (
        <p
            role="alert"
            className="border-destructive border-l-2 pl-4 text-destructive text-sm leading-6"
        >
            {message}
        </p>
    ) : null;
}
