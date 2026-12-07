"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import type { JSX } from "react";
import { useId } from "react";

export const PlanningCheck = ({
    label,
    checked,
    onChange,
    disabled = false,
}: {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
}): JSX.Element => {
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
};
