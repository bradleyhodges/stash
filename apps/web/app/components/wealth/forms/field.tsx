"use client";

import { Badge } from "@repo/design-system/components/badge";
import type { CalendarProps } from "@repo/design-system/components/calendar";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import {
    type ComponentProps,
    type FocusEvent,
    type InputEvent,
    type ReactNode,
    useCallback,
    useId,
} from "react";
import { InfoPopover } from "../shared/info-popover";
import { DateInput } from "./date-input";
import {
    FieldError,
    useFieldBinding,
    useFieldErrorReporter,
} from "./form-state";

type FieldControl = {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
    ref: (node: HTMLElement | null) => void;
    onInput: (event: InputEvent<HTMLElement>) => void;
    onBlur: (event: FocusEvent<HTMLElement>) => void;
};
type InputFieldProps = Omit<ComponentProps<typeof Input>, "children"> & {
    onValueChange?: (value: string) => void;
    label: string;
    hint?: string;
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
};
type DateFieldProps = InputFieldProps & {
    type: "date";
    calendarProps?: CalendarProps;
};
type FieldProps = DateFieldProps | InputFieldProps;

function fieldControl(
    id: string,
    hint: string | undefined,
    describedBy: string | undefined,
    binding: ReturnType<typeof useFieldBinding>,
): FieldControl {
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
}

export function Field({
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
    ...props
}: FieldProps) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const binding = useFieldBinding({ ...props, required, label });
    useFieldErrorReporter(binding.error, onFieldError, onFieldErrorCleared);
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

    const Comp = orientation === "horizontal" ? "li" : "div";

    const Label = () => (
        <>
            <label
                htmlFor={id}
                className={cn(
                    "flex flex-row items-center gap-0.5 font-semibold text-[#32373d] text-sm dark:text-foreground",
                    !showLabel && "sr-only",
                )}
            >
                {label}
                {!required && (
                    <Badge variant="secondary" className="text-gray-500">
                        Optional
                    </Badge>
                )}
            </label>

            {showLabel && help && (
                <InfoPopover title={label}>{help}</InfoPopover>
            )}
        </>
    );

    return (
        <Comp
            className={cn(
                "relative",
                showLabel && "space-y-1",
                orientation === "horizontal" &&
                    "flex items-center gap-x-6 py-6",
                containerClassName,
            )}
            data-orientation={orientation}
        >
            <div
                className={cn(
                    "flex gap-1",
                    showLabel ? "min-h-5" : "h-0!",
                    orientation === "horizontal"
                        ? "flex-col items-start gap-0.5 sm:min-w-64 md:min-w-86"
                        : "items-center",
                )}
            >
                {orientation === "vertical" ? (
                    <Label />
                ) : (
                    <div>
                        <Label />
                    </div>
                )}
                {orientation === "horizontal" && hint && (
                    <p
                        id={`${id}-hint`}
                        className={cn(
                            "text-kumo-subtle text-sm leading-5",
                            hintClassName,
                        )}
                    >
                        {hint}
                    </p>
                )}
            </div>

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
                    className={cn("h-9 bg-white", className)}
                />
            ) : (
                <Input
                    placeholders={placeholders}
                    className={cn(
                        "h-9 bg-white",
                        orientation === "horizontal" && "w-full sm:max-w-lg",
                        className,
                    )}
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
                />
            )}

            {!suppressErrorMessage && (
                <FieldError id={`${id}-error`} message={binding.error} />
            )}

            {orientation === "vertical" && hint && (
                <p
                    id={`${id}-hint`}
                    className={cn(
                        "text-kumo-subtle text-sm leading-5",
                        hintClassName,
                    )}
                >
                    {hint}
                </p>
            )}
        </Comp>
    );
}
