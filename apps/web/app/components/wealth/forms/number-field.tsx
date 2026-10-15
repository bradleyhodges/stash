"use client";

import { maskitoTransform } from "@maskito/core";
import { useMaskito } from "@maskito/react";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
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

export function MoneyField({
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
    }) {
    const formCurrency = useContext(FormCurrency);
    const currency = explicitCurrency ?? formCurrency;
    const symbol =
        new Intl.NumberFormat("en-AU", { style: "currency", currency })
            .formatToParts(0)
            .find((part) => part.type === "currency")?.value ?? currency;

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
}

/** A masked amount can carry a related unit or schedule without losing either label. */
export function NumberField({
    label,
    hint,
    help,
    showLabel,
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
    appearAsText = false,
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
}) {
    const options = useMemo(
        () => numberMask(decimals, grouped, forcedPrecision),
        [decimals, grouped, forcedPrecision],
    );
    const maskedRef = useMaskito({ options });
    const value = maskedControlValue(props.value, options);
    const defaultValue = maskedControlValue(props.defaultValue, options);
    const inputRef = useCallback(
        (input: HTMLInputElement | null) => {
            maskedRef(input);
            input?.setCustomValidity(
                numericValidity(input.value, label, min, max),
            );
        },
        [maskedRef, label, min, max],
    );

    return (
        <Field
            label={label}
            hint={hint}
            help={help}
            showLabel={showLabel}
            containerClassName={containerClassName}
            icon={icon}
            id={props.id}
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
                                "peer h-9 tabular-nums",
                                appearAsText
                                    ? "pointer-events-none! border-none! bg-transparent! shadow-none! ring-0!"
                                    : "bg-white",
                                prefix &&
                                    (prefix.length > 1 ? "ps-14" : "ps-7"),
                                suffix && "pe-14",
                                children &&
                                    "rounded-e-none shadow-none focus-visible:relative focus-visible:z-10",
                                className,
                            )}
                            ref={inputRef}
                            {...(value === undefined ? {} : { value })}
                            {...(defaultValue === undefined
                                ? {}
                                : { defaultValue })}
                            onInput={(event) => {
                                const input = event.currentTarget;
                                input.setCustomValidity(
                                    numericValidity(
                                        input.value,
                                        label,
                                        min,
                                        max,
                                    ),
                                );
                                onInput?.(event);
                            }}
                        />
                        {prefix && (
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-s-0 inset-y-0 flex items-center ps-3 text-muted-foreground peer-disabled:opacity-50"
                            >
                                {prefix}
                            </span>
                        )}
                        {suffix && (
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-e-0 inset-y-0 flex items-center pe-3 text-muted-foreground peer-disabled:opacity-50"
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
}

/** Maskito only reformats typed input, so controlled values have to be masked first. */
function maskedControlValue(
    value: string | number | readonly string[] | undefined,
    options: Parameters<typeof maskitoTransform>[1],
) {
    if (typeof value !== "string" && typeof value !== "number") return value;
    return maskitoTransform(String(value), options);
}
