"use client";

import type { CalendarProps } from "@repo/design-system/components/calendar";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import {
    type ComponentProps,
    type FocusEvent,
    type InputEvent,
    type ReactNode,
    useCallback,
    useId,
} from "react";
import { DateInput } from "./date-input";
import { FieldLayout } from "./field-layout";
import {
    FieldError,
    useFieldBinding,
    useFieldErrorReporter,
} from "./form-state";

interface FieldControl {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
    ref: (node: HTMLElement | null) => void;
    onInput: (event: InputEvent<HTMLElement>) => void;
    onBlur: (event: FocusEvent<HTMLElement>) => void;
}

export type InputFieldProps = Omit<ComponentProps<typeof Input>, "children"> & {
    onValueChange?: (value: string) => void;
    label: string;
    hint?: string | ReactNode;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    orientation?: "vertical" | "horizontal";
    containerClassName?: string;
    children?: ReactNode | ((control: FieldControl) => ReactNode);
    placeholders?: string[];
    hintClassName?: string;
    onFieldError?: (error: string) => void;
    onFieldErrorCleared?: () => void;
    suppressErrorMessage?: boolean;
    controlFooter?: ReactNode;
    advanced?: boolean;
};

type DateFieldProps = InputFieldProps & {
    type: "date";
    calendarProps?: CalendarProps;
};

export type FieldProps = DateFieldProps | InputFieldProps;

export const fieldControl = (
    id: string,
    hint: string | ReactNode | undefined,
    describedBy: string | undefined,
    binding: ReturnType<typeof useFieldBinding>,
): FieldControl => {
    return {
        id,
        "aria-describedby":
            [describedBy, hint && `${id}-hint`, binding.error && `${id}-error`]
                .filter(Boolean)
                .join(" ") || undefined,
        "aria-invalid": binding.error ? true : undefined,
        ref: binding.ref,
        onInput: (event) => {
            if (
                "value" in event.currentTarget &&
                typeof event.currentTarget.value === "string"
            )
                binding.change(event.currentTarget.value);
        },
        onBlur: () => binding.blur(),
    };
};

/**
 * Connects an input to form validation and forwards the shared ref to its caller.
 *
 * @param props - Input props, presentation and callbacks for validation state.
 */
export const Field = ({
    label,
    hint,
    help,
    showLabel = true,
    icon,
    className,
    orientation = "vertical",
    containerClassName,
    children,
    id: providedId,
    required = false,
    placeholders,
    hintClassName,
    onValueChange,
    ref: forwardedRef,
    onFieldError,
    onFieldErrorCleared,
    suppressErrorMessage = false,
    controlFooter,
    advanced = false,
    rejectClassNames = false,
    ...props
}: FieldProps): JSX.Element => {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const binding = useFieldBinding({ ...props, required, label });
    useFieldErrorReporter(binding.error, onFieldError, onFieldErrorCleared);

    // Include hints and error IDs alongside any accessibility references supplied by the caller
    const control = fieldControl(id, hint, props["aria-describedby"], binding);
    const attachInput = useCallback(
        (node: HTMLInputElement | null) => {
            binding.ref(node);
            if (typeof forwardedRef === "function") {
                const cleanup = forwardedRef(node);
                if (cleanup)
                    return () => {
                        binding.ref(null);
                        cleanup();
                    };
            } else if (forwardedRef) forwardedRef.current = node;
        },
        [binding.ref, forwardedRef],
    );

    return (
        <FieldLayout
            id={id}
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            optional={!required}
            orientation={orientation}
            containerClassName={containerClassName}
            hintClassName={hintClassName}
            advanced={advanced}
        >
            {icon && icon}

            {children ? (
                typeof children === "function" ? (
                    children(control)
                ) : (
                    children
                )
            ) : props.type === "date" ? (
                <DateInput
                    {...props}
                    id={id}
                    aria-describedby={control["aria-describedby"]}
                    aria-invalid={control["aria-invalid"]}
                    inputRef={attachInput}
                    onDraftChange={binding.change}
                    onValueChange={onValueChange}
                    required={required}
                    label={label}
                    className={cn("h-9 bg-field-solid", className)}
                />
            ) : (
                <Input
                    placeholders={placeholders}
                    className={cn(
                        "keeper-ignore h-9 bg-field-solid",
                        className,
                    )}
                    data-1p-ignore
                    data-bwignore="true"
                    autoComplete="off"
                    {...props}
                    {...control}
                    ref={attachInput}
                    required={required}
                    onInput={(event) => {
                        props.onInput?.(event);
                        control.onInput(event);
                        onValueChange?.(event.currentTarget.value);
                    }}
                    onBlur={(event) => {
                        control.onBlur(event);
                        props.onBlur?.(event);
                    }}
                    rejectClassNames={rejectClassNames}
                />
            )}

            {!suppressErrorMessage && (
                <FieldError id={`${id}-error`} message={binding.error} />
            )}

            {controlFooter}
        </FieldLayout>
    );
};
