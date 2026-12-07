"use client";

import { Checkbox } from "@repo/design-system/components/checkbox";
import { Field, FieldError } from "@repo/design-system/components/field";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { useId } from "react";
import { useController } from "react-hook-form";
import type { FormSchema } from "@/app/schemas/setup/form";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

type CheckboxFieldName = {
    [Key in keyof FormSchema]-?: NonNullable<FormSchema[Key]> extends boolean
        ? Key
        : never;
}[keyof FormSchema];

/**
 * Connects a setup checkbox to validation and its error animation.
 *
 * @param props - The controlled field, label and optional guidance.
 */
export const CheckboxField = ({
    label,
    control,
    name,
    optional = false,
    advanced = false,
    help,
    helpLabel,
    clearErrors,
    disabled = false,
    ...props
}: {
    name: CheckboxFieldName;
} & CommonFieldProps &
    Omit<
        React.ComponentProps<typeof Checkbox>,
        "name" | "value"
    >): JSX.Element => {
    const id = useId();
    const { field, fieldState } = useController({ name, control });
    const { errorAnimationRef, stopErrorAnimation } =
        useFieldErrorAnimation<HTMLDivElement>(control, fieldState.invalid);

    return (
        <Field
            data-invalid={fieldState.invalid}
            className="flex w-full flex-col gap-1"
        >
            <div className="flex w-full flex-row gap-2">
                <div
                    ref={errorAnimationRef}
                    className="animate__animated relative"
                >
                    <div
                        className={cn(
                            "pointer-events-none absolute -inset-px z-10 size-5 rounded-sm bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] select-none peer-[aria-invalid=true]:opacity-100",
                            fieldState.invalid && "opacity-100",
                        )}
                        aria-hidden={true}
                        data-slot="input-border"
                    />

                    <Checkbox
                        {...props}
                        {...field}
                        className={cn(
                            props.className,
                            "animate__animated relative z-20 size-4.5 bg-white",
                            disabled ? "cursor-not-allowed" : "cursor-pointer",
                        )}
                        id={id}
                        value={name}
                        checked={field.value}
                        onCheckedChange={(checked) => {
                            field.onChange(checked);
                            clearErrors(name);
                            stopErrorAnimation();
                        }}
                        aria-invalid={fieldState.invalid}
                        aria-disabled={disabled}
                        disabled={disabled}
                        aria-describedby={`${id}-error`}
                    />
                </div>

                <FieldLabel
                    id={id}
                    label={label}
                    optional={optional}
                    advanced={advanced}
                    help={help}
                    helpLabel={helpLabel}
                    className={cn(
                        "cursor-pointer",
                        disabled && "cursor-not-allowed opacity-60",
                    )}
                />
            </div>

            {fieldState.invalid && (
                <FieldError
                    errors={[
                        fieldState.error?.message
                            ? { message: fieldState.error.message }
                            : undefined,
                    ]}
                    id={`${id}-error`}
                />
            )}
        </Field>
    );
};
