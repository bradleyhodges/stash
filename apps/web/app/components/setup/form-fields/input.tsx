"use client";

import { Field, FieldError } from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import { useId } from "react";
import { type FieldPathByValue, useController } from "react-hook-form";
import type { FormSchema } from "@/app/schemas/setup/form";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

type InputFieldName = FieldPathByValue<FormSchema, string | number>;

/**
 * Connects a setup input to validation and resets its error animation when editing resumes.
 *
 * @param props - The field name, form controller and input presentation.
 */
export const InputField = ({
    label,
    control,
    name,
    optional = false,
    advanced = false,
    help,
    helpLabel,
    clearErrors,
    ...props
}: {
    name: InputFieldName;
} & CommonFieldProps &
    Omit<
        React.ComponentProps<typeof Input>,
        "name" | "value"
    >): JSX.Element => {
    const id = useId();
    const { field, fieldState } = useController({ name, control });
    const { errorAnimationRef, stopErrorAnimation } =
        useFieldErrorAnimation<HTMLInputElement>(control, fieldState.invalid);

    return (
        <Field
            data-invalid={fieldState.invalid}
            className="flex w-full flex-col gap-1"
        >
            <FieldLabel
                id={id}
                label={label}
                optional={optional}
                advanced={advanced}
                help={help}
                helpLabel={helpLabel}
            />

            <Input
                {...props}
                {...field}
                ref={(element) => {
                    field.ref(element);
                    errorAnimationRef.current = element;
                }}
                id={id}
                aria-invalid={fieldState.invalid}
                aria-describedby={`${id}-error`}
                className={cn(props.className, "animate__animated")}
                onKeyDown={() => {
                    clearErrors(name);
                    stopErrorAnimation();
                }}
            />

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
