"use client";

import { maskitoTransform } from "@maskito/core";
import { useMaskito } from "@maskito/react";
import { Input } from "@repo/design-system/components/input";
import {
    InputOTP,
    InputOTPGroup,
    InputOTPSeparator,
    InputOTPSlot,
} from "@repo/design-system/components/input-otp";
import { cn } from "@repo/design-system/lib/utils";
import {
    type ComponentProps,
    type PropsWithChildren,
    type ReactElement,
    useCallback,
    useId,
} from "react";
import { productKeyMask } from "@/lib/maskito";
import {
    Field,
    fieldControl,
    type InputFieldProps,
} from "../../../wealth/forms/field";
import {
    useFieldBinding,
    useFieldErrorReporter,
} from "../../../wealth/forms/form-state";

/**
 * Normalizes controlled and uncontrolled key values so pasted or existing values use the
 * same mask.
 *
 * @param props - Input options and any content passed to the shared field.
 */
export const StashProductKeyField = ({
    children,
    ...props
}: PropsWithChildren<ComponentProps<typeof Field>>): ReactElement => {
    const options = productKeyMask();
    const maskedRef = useMaskito({ options });
    const value = maskedControlValue(props.value, options);
    const defaultValue = maskedControlValue(props.defaultValue, options);
    const inputRef = useCallback(
        (input: HTMLInputElement | null) => {
            maskedRef(input);
            input?.setCustomValidity("");
        },
        [maskedRef],
    );

    return (
        <Field
            {...props}
            label={props.label}
            hint={props.hint}
            help={props.help}
            showLabel={props.showLabel}
            orientation={props.orientation}
            hintClassName={props.hintClassName}
            controlFooter={props.controlFooter}
            containerClassName={props.containerClassName}
            icon={props.icon}
            id={props.id}
            required={props.required}
            name={props.name}
            value={value}
            defaultValue={defaultValue}
            disabled={props.disabled}
            onFieldError={props.onFieldError}
            onFieldErrorCleared={props.onFieldErrorCleared}
            suppressErrorMessage={props.suppressErrorMessage}
        >
            {(control) => (
                <div className={cn("relative flex min-w-0 items-stretch")}>
                    <div className="relative min-w-0 flex-1">
                        <Input
                            {...props}
                            {...control}
                            type="text"
                            ref={(node) => {
                                inputRef(node);
                                control.ref(node);
                            }}
                            required={props.required}
                            onBlur={(event) => {
                                control.onBlur(event);
                                props.onBlur?.(event);
                            }}
                            {...(value === undefined ? {} : { value })}
                            {...(defaultValue === undefined
                                ? {}
                                : { defaultValue })}
                            onInput={(event) => {
                                const input = event.currentTarget;
                                input.setCustomValidity("");
                                props.onInput?.(event);
                                props.onValueChange?.(input.value);
                                control.onInput(event);
                            }}
                            className={cn(
                                "keeper-ignore uppercase",
                                props.className,
                            )}
                            data-1p-ignore
                            data-bwignore="true"
                            autoComplete="off"
                            autoCorrect="off"
                        />

                        {props.prefix && (
                            <span
                                aria-hidden="true"
                                className="inset-s-0 pointer-events-none absolute inset-y-0 z-10 flex h-9 items-center py-1 ps-3 text-base leading-9! text-muted-foreground peer-disabled:opacity-50"
                            >
                                {props.prefix}
                            </span>
                        )}
                    </div>

                    {children && (
                        <div className="-ms-px max-w-[52%] shrink-0 [&_button]:h-9 [&_button]:rounded-s-none [&_button]:shadow-none [&_select]:h-9 [&_select]:rounded-s-none [&_select]:shadow-none">
                            {children}
                        </div>
                    )}
                </div>
            )}
        </Field>
    );
};

/**
 * Binds the 25 key characters to the shared form and exposes validation through the grouped
 * control.
 */
export const SegmentedStashProductKeyField = ({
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
}: InputFieldProps): ReactElement => {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const binding = useFieldBinding({
        ...props,
        required,
        label,
    });
    useFieldErrorReporter(binding.error, onFieldError, onFieldErrorCleared);

    // Associate hints and field errors with the single accessible input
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

    const slots = Array.from({ length: 25 }, (_, index) => index);

    const inputProps = { ...props, children: undefined } as Omit<
        ComponentProps<typeof InputOTP>,
        "children"
    > & { render?: undefined };

    return (
        <InputOTP
            containerClassName={cn(
                "keeper-ignore flex h-9 flex-row items-center justify-center gap-x-1 bg-white",
                "[&_[data-slot=input-otp-slot]]:border-gray-100! [&_[data-slot=input-otp-slot]]:font-geist-mono [&_[data-slot=input-otp-slot]]:font-semibold [&_[data-slot=input-otp-slot]]:uppercase [&_[data-slot=input-otp-slot]]:shadow-none! [&_[data-slot=input-otp-slot]]:ring-0!",
                "*:data-[slot=input-otp-group]:border *:data-[slot=input-otp-group]:has-aria-invalid:border-destructive [&_[data-slot=input-otp-slot][data-active=true]]:bg-primary/5",
                "*:data-[slot=input-otp-group]:has-data-[active=true]:border-ring *:data-[slot=input-otp-group]:has-data-[active=true]:ring-3 *:data-[slot=input-otp-group]:has-data-[active=true]:ring-ring/50 *:data-[slot=input-otp-group]:has-data-[active=true]:aria-invalid:border-destructive *:data-[slot=input-otp-group]:has-data-[active=true]:aria-invalid:ring-destructive/20",
                "*:data-[slot=input-otp-group]:has-[[data-active=true][aria-invalid=true]]:ring-destructive/20 dark:bg-input/30 dark:*:data-[slot=input-otp-group]:has-[[data-active=true][aria-invalid=true]]:ring-destructive/40",
                className,
            )}
            data-1p-ignore
            data-bwignore="true"
            autoComplete="off"
            {...inputProps}
            {...control}
            maxLength={25}
            ref={attachInput}
            required={required}
            pasteTransformer={(pasted) =>
                pasted.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
            }
            onPaste={(e) => {
                e.preventDefault();
                const pasted = e.clipboardData.getData("text");
                const sanitized = pasted
                    .replace(/[^a-zA-Z0-9]/g, "")
                    .toUpperCase()
                    .slice(0, 25);
                const input = e.currentTarget;

                // Use native setter so React's internal value tracker recognizes the change
                const nativeSetter = Object.getOwnPropertyDescriptor(
                    window.HTMLInputElement.prototype,
                    "value",
                )?.set;
                nativeSetter?.call(input, sanitized);

                // Trigger native 'input' event so onInput & your control wrapper pick it up
                input.dispatchEvent(new Event("input", { bubbles: true }));
            }}
            onInput={(event) => {
                const sanitized = event.currentTarget.value
                    .replace(/[^a-zA-Z0-9]/g, "")
                    .toUpperCase()
                    .slice(0, 25);
                event.currentTarget.value = sanitized;
                props.onInput?.(event);
                control.onInput(event);
                onValueChange?.(sanitized);
            }}
            onBlur={(event) => {
                control.onBlur(event);
                props.onBlur?.(event);
            }}
        >
            <InputOTPGroup>
                {slots.slice(0, 5).map((index) => (
                    <InputOTPSlot key={index} index={index} />
                ))}
            </InputOTPGroup>

            <InputOTPSeparator />

            <InputOTPGroup>
                {slots.slice(5, 10).map((index) => (
                    <InputOTPSlot key={index} index={index} />
                ))}
            </InputOTPGroup>

            <InputOTPSeparator />

            <InputOTPGroup>
                {slots.slice(10, 15).map((index) => (
                    <InputOTPSlot key={index} index={index} />
                ))}
            </InputOTPGroup>

            <InputOTPSeparator />

            <InputOTPGroup>
                {slots.slice(15, 20).map((index) => (
                    <InputOTPSlot key={index} index={index} />
                ))}
            </InputOTPGroup>

            <InputOTPSeparator />

            <InputOTPGroup>
                {slots.slice(20, 25).map((index) => (
                    <InputOTPSlot key={index} index={index} />
                ))}
            </InputOTPGroup>
        </InputOTP>
    );
};

/** Maskito only reformats typed input, so controlled values have to be masked first. */
const maskedControlValue = (
    value: string | number | readonly string[] | undefined,
    options: Parameters<typeof maskitoTransform>[1],
): string | readonly string[] | undefined => {
    if (typeof value !== "string" && typeof value !== "number") return value;

    return maskitoTransform(String(value), options);
};
