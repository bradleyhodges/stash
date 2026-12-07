"use client";

import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconAlertCircle } from "@tabler/icons-react";
import { domAnimation, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import type { JSX } from "react";
import {
    createContext,
    type ReactNode,
    useCallback,
    useContext,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
} from "react";
import { type FieldErrors, type UseFormReturn, useForm } from "react-hook-form";

type FormValue = string | boolean;
type FormValues = Record<string, FormValue>;
type Control = HTMLElement & {
    value?: string;
    validationMessage?: string;
    disabled?: boolean;
};
interface FieldRegistration {
    node: Control | null;
    read: () => FormValue;
    validate: () => string | true;
}

export type FormValidation = (data: FormData) => Record<string, string>;

interface FormState {
    methods: UseFormReturn<FormValues>;
    fields: Map<string, FieldRegistration>;
}

const FormContext = createContext<FormState | null>(null);

/** Shared registration keeps custom controls and native fields in the same validation lifecycle. */
export const useAppForm = (validate?: FormValidation): FormState => {
    const fields = useRef(new Map<string, FieldRegistration>());
    const validation = useRef(validate);
    useLayoutEffect(() => {
        validation.current = validate;
    }, [validate]);
    const methods = useForm<FormValues>({
        mode: "onSubmit",
        reValidateMode: "onChange",
        shouldFocusError: false,
        resolver: (values) => {
            const errors: FieldErrors<FormValues> = {};
            const element = [...fields.current.values()]
                .find((field) => field.node)
                ?.node?.closest("form");
            if (validation.current && element) {
                for (const [name, message] of Object.entries(
                    validation.current(new FormData(element)),
                ))
                    errors[name] = { type: "validate", message };
            }
            for (const [name, field] of fields.current) {
                const message = field.validate();
                if (message !== true)
                    errors[name] = { type: "validate", message };
            }

            return Object.keys(errors).length
                ? { values: {}, errors }
                : { values, errors: {} };
        },
    });

    return { methods, fields: fields.current };
};

export const AppFormProvider = ({
    form,
    children,
}: {
    form: FormState;
    children: ReactNode;
}): JSX.Element => <FormContext value={form}>{children}</FormContext>;

export const useOptionalAppForm = (): FormState | null =>
    useContext(FormContext);

type FieldBinding = {
    name: string;
    error: string | undefined;
    ref: (element: Control | null) => void;
    change: (next: FormValue) => void;
    blur: () => void;
};

/**
 * Registers a control and coordinates native, custom and form-level validation as its value
 * and constraints change.
 *
 * @param props - The control's identity, value source and validation settings.
 *
 * @returns The registered name, error, ref and input events.
 */
export const useFieldBinding = ({
    name: suppliedName,
    label,
    value,
    defaultValue,
    required,
    disabled,
    validate,
}: {
    name?: string;
    label: string;
    value?: string | number | boolean | readonly string[] | null;
    defaultValue?: string | number | boolean | readonly string[] | null;
    required?: boolean;
    disabled?: boolean;
    validate?: (value: FormValue) => string | undefined;
}): FieldBinding => {
    const generatedName = useId();
    const name = suppliedName ?? generatedName;
    const form = useOptionalAppForm();
    const node = useRef<Control | null>(null);
    const options = useRef({
        value,
        defaultValue,
        required,
        disabled,
        validate,
        label,
    });

    // Keep the current validation rules available to an existing field registration
    useLayoutEffect(() => {
        options.current = {
            value,
            defaultValue,
            required,
            disabled,
            validate,
            label,
        };
    }, [value, defaultValue, required, disabled, validate, label]);
    const { register, unregister, resetField, setValue, getValues, trigger } =
        form?.methods ?? {};
    const fields = form?.fields;
    const submitted = form?.methods.formState.isSubmitted ?? false;
    const error = form?.methods.formState.errors[name]?.message;

    // Prefer the controlled value, then read from the element or its default
    const read = useCallback((): FormValue => {
        const current = options.current;
        const result =
            current.value ?? node.current?.value ?? current.defaultValue ?? "";

        return typeof result === "boolean" ? result : String(result);
    }, []);
    useEffect(() => {
        if (!register || !unregister || !resetField || !fields) return;
        const field: FieldRegistration = {
            node: node.current,
            read,
            validate: () => {
                const current = options.current;
                if (current.disabled || node.current?.matches(":disabled"))
                    return true;
                const currentValue = read();
                if (
                    current.required &&
                    (currentValue === false ||
                        String(currentValue).trim() === "")
                )
                    return `${current.label} is required.`;

                return (
                    current.validate?.(currentValue) ||
                    node.current?.validationMessage ||
                    true
                );
            },
        };
        fields.set(name, field);
        register(name);
        resetField(name, { defaultValue: read() });

        return () => {
            fields.delete(name);
            unregister(name);
        };
    }, [fields, name, read, register, unregister, resetField]);
    useEffect(() => {
        if (value === undefined || !setValue || !getValues) return;
        const next = typeof value === "boolean" ? value : String(value ?? "");
        if (getValues(name) !== next)
            setValue(name, next, {
                shouldDirty: true,
                shouldValidate: submitted,
            });
    }, [value, name, getValues, setValue, submitted]);

    // Track constraint changes independently of the value so a submitted field can be revalidated
    const constraints = useRef({ required, disabled });
    useEffect(() => {
        const changed =
            constraints.current.required !== required ||
            constraints.current.disabled !== disabled;
        constraints.current = { required, disabled };
        // A condition can invalidate or resolve a submitted field without changing its value.
        if (changed && submitted) void trigger?.(name);
    }, [required, disabled, submitted, trigger, name]);
    const ref = useCallback(
        (element: Control | null) => {
            node.current = element;
            const field = fields?.get(name);
            if (field) field.node = element;
        },
        [fields, name],
    );

    return {
        name,
        error,
        ref,
        change: (next: FormValue): void => {
            setValue?.(name, next, {
                shouldDirty: true,
                shouldValidate: submitted,
            });
        },
        blur: (): void => {
            setValue?.(name, read(), {
                shouldTouch: true,
                shouldValidate: submitted,
            });
        },
    };
};

/**
 * Parent callbacks are usually inline, so the effect must follow the message
 * rather than callback identity. Otherwise cleanup setState retriggers the effect.
 */
export const useFieldErrorReporter = (
    error: string | undefined,
    onFieldError?: (error: string) => void,
    onFieldErrorCleared?: () => void,
): void => {
    const onError = useRef(onFieldError);
    const onCleared = useRef(onFieldErrorCleared);
    const reported = useRef<string | undefined>(undefined);

    useLayoutEffect(() => {
        onError.current = onFieldError;
        onCleared.current = onFieldErrorCleared;
    });

    useEffect(() => {
        const message = error || undefined;
        if (message === reported.current) return;
        const previous = reported.current;
        reported.current = message;
        if (message) onError.current?.(message);
        else if (previous) onCleared.current?.();
    }, [error]);

    useEffect(() => {
        return () => {
            if (!reported.current) return;
            reported.current = undefined;
            onCleared.current?.();
        };
    }, []);
};

export const FieldError = ({
    id,
    className,
    message,
}: {
    id: string;
    className?: string;
    message?: string;
}): JSX.Element | null => {
    return message ? (
        <p
            id={id}
            role="alert"
            aria-live="polite"
            className={cn(
                "mt-2 flex flex-row items-center gap-1 text-xs text-red-700 dark:text-red-400",
                className,
            )}
        >
            <IconAlertCircle className="size-4" />

            <span>{message}</span>
        </p>
    ) : null;
};

/**
 * Counts validation errors inside the named tab, including its nested panels.
 *
 * @param props - The owning form tab's value.
 *
 * @returns The accessible error count, when there are errors.
 */
export const FormTabErrors = ({
    value,
}: {
    value: string;
}): JSX.Element | null => {
    const form = useOptionalAppForm();
    const count = Object.keys(form?.methods.formState.errors ?? {}).filter(
        (name) => {
            let panel = form?.fields
                .get(name)
                ?.node?.closest("[data-form-tab]");
            while (panel) {
                if (panel.getAttribute("data-form-tab") === value) return true;
                panel = panel.parentElement?.closest("[data-form-tab]");
            }

            return false;
        },
    ).length;
    if (!count) return null;

    return (
        <LazyMotion features={domAnimation}>
            <m.span
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                data-slot="form-tab-errors"
                className="-ml-1 inline-flex size-4.5 items-center justify-center rounded-full bg-red-600/15 text-xs text-red-700 tabular-nums transition-colors group-hover/tabs-trigger:bg-gray-400/20 group-hover/tabs-trigger:text-inherit group-data-active/tabs-trigger:hidden dark:bg-red-400/15 dark:text-red-300"
            >
                <Tooltip>
                    <TooltipTrigger
                        delay={500}
                        render={
                            <span className="inline-flex size-4.5 items-center justify-center">
                                <IconAlertCircle
                                    stroke={2}
                                    className="size-4"
                                />

                                <span className="sr-only">
                                    {count}{" "}
                                    {count === 1
                                        ? "field needs"
                                        : "fields need"}{" "}
                                    attention
                                </span>
                            </span>
                        }
                    />

                    <TooltipContent>
                        <p>
                            {count}{" "}
                            {count === 1 ? "field needs" : "fields need"}{" "}
                            attention
                        </p>
                    </TooltipContent>
                </Tooltip>
            </m.span>
        </LazyMotion>
    );
};

export { focusFormError } from "./focus-form-error";
