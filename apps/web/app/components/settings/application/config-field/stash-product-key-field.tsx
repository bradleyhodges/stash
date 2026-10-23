"use client";

import { maskitoTransform } from "@maskito/core";
import { useMaskito } from "@maskito/react";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import {
    type ComponentProps,
    type PropsWithChildren,
    useCallback,
} from "react";
import { productKeyMask } from "@/lib/maskito";
import { Field } from "../../../wealth/forms/field";

export const StashProductKeyField = ({
    children,
    ...props
}: PropsWithChildren<ComponentProps<typeof Field>>) => {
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
                <div
                    className={cn(
                        "relative flex min-w-0 items-stretch",
                        props.containerClassName,
                    )}
                >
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
                                className="pointer-events-none absolute inset-s-0 inset-y-0 z-10 flex h-9 items-center py-1 ps-3 text-base text-muted-foreground leading-9! peer-disabled:opacity-50 md:text-sm"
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

/** Maskito only reformats typed input, so controlled values have to be masked first. */
function maskedControlValue(
    value: string | number | readonly string[] | undefined,
    options: Parameters<typeof maskitoTransform>[1],
) {
    if (typeof value !== "string" && typeof value !== "number") return value;
    return maskitoTransform(String(value), options);
}
