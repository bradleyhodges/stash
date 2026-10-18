"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { type ComponentProps, useState } from "react";
import { useFieldBinding } from "./form-state";

export function FormCheckbox({
    label,
    checked,
    defaultChecked = false,
    onCheckedChange,
    ...props
}: ComponentProps<typeof Checkbox> & { label: string }) {
    const [local, setLocal] = useState(defaultChecked);
    const value = checked ?? local;
    const binding = useFieldBinding({
        name: props.name,
        label,
        value,
        required: props.required,
        disabled: props.disabled,
    });
    return (
        <Checkbox
            {...props}
            ref={binding.ref}
            checked={value}
            aria-invalid={binding.error ? true : undefined}
            onCheckedChange={(next, details) => {
                setLocal(next);
                binding.change(next);
                onCheckedChange?.(next, details);
            }}
        />
    );
}
