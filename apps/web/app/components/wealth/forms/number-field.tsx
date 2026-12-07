"use client";

import { type MaskitoOptions, maskitoTransform } from "@maskito/core";
import { useMaskito } from "@maskito/react";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import type { JSX } from "react";
import {
    type ComponentProps,
    type ReactNode,
    useCallback,
    useContext,
    useMemo,
} from "react";
import { numberMask, numericValidity } from "@/lib/maskito";
import { FormCurrency } from "./currency-context";
import { Field } from "./field";

type FieldProps = ComponentProps<typeof Field>;

/**
 * Applies the currency-specific input mask while allowing the form to store the original
 * value.
 *
 * @param props - Currency, display options and shared input props.
 */
export const MoneyField = ({
    allowCents = true,
    currency: explicitCurrency,
    appearAsText = false,
    forcedPrecision = null,
    ...props
}: {
    allowCents?: boolean;
    currency?: string;
    children?: ReactNode;
    topLevelClassName?: string;
    appearAsText?: boolean;
    forcedPrecision?: number | null;
} & Omit<FieldProps, "children"> & {
        appearAsText?: boolean;
    }): JSX.Element => {
    const formCurrency = useContext(FormCurrency);
    const currency = explicitCurrency ?? formCurrency;
    const symbol = useMemo(
        () =>
            new Intl.NumberFormat("en-AU", { style: "currency", currency })
                .formatToParts(0)
                .find((part) => part.type === "currency")?.value ?? currency,
        [currency],
    );

    return (
        <NumberField
            required
            min={0}
            decimals={allowCents ? 2 : 0}
            prefix={symbol}
            forcedPrecision={forcedPrecision}
            appearAsText={appearAsText}
            {...props}
        />
    );
};

export const ABNField = ({
    ...props
}: Omit<FieldProps, "children" | "type">): JSX.Element => {
    const abnMask: MaskitoOptions = {
        mask: [
            ...Array.from<RegExp>({ length: 2 }).fill(/\d/),
            " ",
            ...Array.from<RegExp>({ length: 3 }).fill(/\d/),
            " ",
            ...Array.from<RegExp>({ length: 3 }).fill(/\d/),
            " ",
            ...Array.from<RegExp>({ length: 3 }).fill(/\d/),
        ],
    };

    return (
        <NumberField
            {...props}
            mask={abnMask}
            pattern="[0-9]{2} [0-9]{3} [0-9]{3} [0-9]{3}"
        />
    );
};

/** A masked amount can carry a related unit or schedule without losing either label. */
export const NumberField = ({
    label,
    hint,
    help,
    showLabel,
    orientation,
    hintClassName,
    controlFooter,
    containerClassName,
    icon,
    className,
    children,
    topLevelClassName,
    prefix,
    suffix,
    decimals = 2,
    forcedPrecision = null,
    grouped = true,
    min,
    max,
    onInput,
    onValueChange,
    appearAsText = false,
    mask,
    required = false,
    onFieldError,
    onFieldErrorCleared,
    suppressErrorMessage = false,
    advanced = false,
    ...props
}: Omit<FieldProps, "children" | "type"> & {
    children?: ReactNode;
    topLevelClassName?: string;
    prefix?: string;
    suffix?: string;
    decimals?: number;
    forcedPrecision?: number | null;
    grouped?: boolean;
    appearAsText?: boolean;
    mask?: MaskitoOptions;
    required?: boolean;
}): JSX.Element => {
    const options = useMemo(() => {
        if (mask) return mask;

        return numberMask(decimals, grouped, forcedPrecision);
    }, [decimals, grouped, forcedPrecision, mask]);

    const maskedRef = useMaskito({ options });
    const value = maskedControlValue(props.value, options);
    const defaultValue = maskedControlValue(props.defaultValue, options);
    const inputRef = useCallback(
        (input: HTMLInputElement | null) => {
            maskedRef(input);
            input?.setCustomValidity(
                mask ? "" : numericValidity(input.value, label, min, max),
            );
        },
        [maskedRef, label, min, max, mask],
    );

    return (
        <Field
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            orientation={orientation}
            hintClassName={hintClassName}
            controlFooter={controlFooter}
            containerClassName={containerClassName}
            icon={icon}
            id={props.id}
            required={required}
            name={props.name}
            value={value}
            defaultValue={defaultValue}
            disabled={props.disabled}
            onFieldError={onFieldError}
            onFieldErrorCleared={onFieldErrorCleared}
            suppressErrorMessage={suppressErrorMessage}
            advanced={advanced}
        >
            {(control) => (
                <div
                    className={cn(
                        "relative flex min-w-0 items-stretch",
                        topLevelClassName,
                    )}
                >
                    <div className="relative min-w-0 flex-1">
                        <Input
                            {...props}
                            {...control}
                            type="text"
                            inputMode={decimals ? "decimal" : "numeric"}
                            className={cn(
                                "peer z-5 h-9 align-middle! leading-9! tabular-nums",
                                appearAsText
                                    ? "pointer-events-none! border-none! bg-transparent! shadow-none! ring-0!"
                                    : "bg-field-solid",
                                prefix &&
                                    (prefix.length > 1 ? "ps-14" : "ps-7"),
                                suffix && "pe-14",
                                children &&
                                    "rounded-e-none shadow-none focus-visible:relative focus-visible:z-10",
                                props.disabled &&
                                    "bg-gray-300/50! text-gray-500/70!",
                                className,
                            )}
                            ref={(node) => {
                                inputRef(node);
                                control.ref(node);
                            }}
                            required={required}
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
                                input.setCustomValidity(
                                    mask
                                        ? ""
                                        : numericValidity(
                                              input.value,
                                              label,
                                              min,
                                              max,
                                          ),
                                );
                                onInput?.(event);
                                onValueChange?.(
                                    input.value.replaceAll(",", ""),
                                );
                                control.onInput(event);
                            }}
                        />

                        {prefix && (
                            <span
                                aria-hidden="true"
                                className="inset-s-0 pointer-events-none absolute inset-y-0 z-10 flex h-9 items-center py-1 ps-3 text-base leading-9! text-muted-foreground peer-disabled:opacity-50"
                            >
                                {prefix}
                            </span>
                        )}

                        {suffix && (
                            <span
                                aria-hidden="true"
                                className="inset-e-0 pointer-events-none absolute inset-y-0 z-10 flex h-9 items-center py-1 pe-3 text-base leading-9! text-muted-foreground peer-disabled:opacity-50"
                            >
                                {suffix}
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
const maskedControlValue = (
    value: string | number | readonly string[] | undefined,
    options: Parameters<typeof maskitoTransform>[1],
) => {
    if (typeof value !== "string" && typeof value !== "number") return value;

    return maskitoTransform(String(value), options);
};
