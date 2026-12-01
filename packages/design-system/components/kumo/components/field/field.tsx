import { Field as FieldBase } from "@base-ui/react/field";
import type { ReactNode } from "react";

import { cn } from "../../utils/cn";
import { Label, LabelWithTooltip } from "../label/label";
import { fieldVariants, type KumoFieldVariantsProps } from "./field.variants";
import type { FieldErrorMatch } from "./field-error";

export type { FieldErrorMatch } from "./field-error";

/**
 * Field component props - wraps a form control with label, description, and error message.
 *
 * @example
 * ```tsx
 * <Field label="Email" required>
 *   <Input placeholder="you@example.com" />
 * </Field>
 *
 * <Field label="Phone" required={false} description="We'll only use this for account recovery.">
 *   <Input placeholder="+1 555-0000" />
 * </Field>
 * ```
 */
export interface FieldProps extends KumoFieldVariantsProps {
    /** The form control element(s) to wrap (Input, Select, Checkbox, etc.). */
    children: ReactNode;
    /** The label content - can be a string or any React node. */
    label: ReactNode;
    /**
     * When explicitly `false`, shows gray "(optional)" text after the label.
     * When `true` or `undefined`, no indicator is shown.
     */
    required?: boolean;
    /** Tooltip content displayed next to the label via an info icon. */
    labelTooltip?: ReactNode;
    /** Validation error with a message and a browser `ValidityState` match key. */
    error?: {
        message: ReactNode;
        match: FieldErrorMatch;
    };
    /** Helper text displayed below the control (hidden when `error` is present). */
    description?: ReactNode;
    /** When `true`, places the control before the label (for checkbox/switch layouts). */
    controlFirst?: boolean;
    /**
     * When `true`, Field renders layout, description, and error but skips
     * the `<label>` element. Use when the child component provides its own
     * accessible label (e.g. Select uses Base UI's `Select.Label` to avoid
     * hover/focus coupling from native `<label>`).
     * @default false
     */
    hideLabel?: boolean;
}

/**
 * Form field wrapper that provides a label, optional description, and error display
 * around any form control. Built on Base UI Field primitives.
 *
 * @example
 * ```tsx
 * <Field label="Username">
 *   <Input placeholder="Choose a username" />
 * </Field>
 * ```
 */
export function Field({
    children,
    label,
    required,
    labelTooltip,
    error,
    description,
    controlFirst = false,
    hideLabel = false,
}: FieldProps) {
    // Show "(optional)" when required is explicitly false
    const showOptional = required === false;

    return (
        <FieldBase.Root className={fieldVariants({ controlFirst })}>
            {!hideLabel && (
                <LabelWithTooltip tooltip={labelTooltip}>
                    <FieldBase.Label className="text-kumo-default m-0 text-base font-medium select-none">
                        <Label showOptional={showOptional} asContent>
                            {label}
                        </Label>
                    </FieldBase.Label>
                </LabelWithTooltip>
            )}
            {children}
            {error ? (
                <FieldBase.Error
                    className={cn(
                        "text-kumo-danger text-sm leading-snug",
                        // Span full width in horizontal layout
                        "col-span-full",
                    )}
                    match={error.match}
                >
                    {error.message}
                </FieldBase.Error>
            ) : (
                description && (
                    <FieldBase.Description
                        className={cn(
                            "text-kumo-subtle text-sm leading-snug",
                            // Span full width in horizontal layout
                            "col-span-full",
                        )}
                    >
                        {description}
                    </FieldBase.Description>
                )
            )}
        </FieldBase.Root>
    );
}
