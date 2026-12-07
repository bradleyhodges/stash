"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { type ComponentProps, useId, useState } from "react";
import { FieldLayout, type FieldLayoutProps } from "./field-layout";
import { FieldError, useFieldBinding } from "./form-state";

/**
 * Registers the checked value with the shared form and optionally wraps it in a labelled
 * row.
 *
 * @param props - Controlled or default checkbox state, validation rules and layout.
 */
export const FormCheckbox = ({
    label,
    checked,
    defaultChecked = false,
    onCheckedChange,
    id: providedId,
    orientation,
    hint,
    help,
    showLabel,
    containerClassName,
    hintClassName,
    advanced = false,
    ...props
}: ComponentProps<typeof Checkbox> &
    Omit<FieldLayoutProps, "id" | "children" | "optional">): JSX.Element => {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const [local, setLocal] = useState(defaultChecked);
    const value = checked ?? local;
    const binding = useFieldBinding({
        name: props.name,
        label,
        value,
        required: props.required,
        disabled: props.disabled,
    });

    const checkbox = (
        <Checkbox
            {...props}
            id={id}
            nativeButton={props.nativeButton ?? Boolean(orientation)}
            render={
                props.render ??
                (orientation ? <button type="button" /> : undefined)
            }
            ref={binding.ref}
            checked={value}
            aria-invalid={binding.error ? true : undefined}
            aria-describedby={
                [
                    props["aria-describedby"],
                    orientation && hint && `${id}-hint`,
                    orientation && binding.error && `${id}-error`,
                ]
                    .filter(Boolean)
                    .join(" ") || undefined
            }
            onCheckedChange={(next, details) => {
                setLocal(next);
                binding.change(next);
                onCheckedChange?.(next, details);
            }}
            className={cn(
                "size-4! min-h-[unset]! shrink-0 grow-0",
                props.className,
            )}
        />
    );

    // Existing inline checkboxes are labelled by their callers.
    if (!orientation) return checkbox;

    return (
        <FieldLayout
            id={id}
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            orientation={orientation}
            containerClassName={containerClassName}
            hintClassName={hintClassName}
            advanced={advanced}
        >
            {checkbox}

            <FieldError id={`${id}-error`} message={binding.error} />
        </FieldLayout>
    );
};
