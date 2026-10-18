"use client";

import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { IconAlertCircle } from "@tabler/icons-react";
import { motion } from "framer-motion";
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
type FieldRegistration = {
    node: Control | null;
    read: () => FormValue;
    validate: () => string | true;
};
export type FormValidation = (data: FormData) => Record<string, string>;
type FormState = {
    methods: UseFormReturn<FormValues>;
    fields: Map<string, FieldRegistration>;
};
const FormContext = createContext<FormState | null>(null);

/** Shared registration keeps custom controls and native fields in the same validation lifecycle. */
export function useAppForm(validate?: FormValidation) {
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
}

export function AppFormProvider({
    form,
    children,
}: {
    form: FormState;
    children: ReactNode;
}) {
    return <FormContext value={form}>{children}</FormContext>;
}

export function useOptionalAppForm() {
    return useContext(FormContext);
}

export function useFieldBinding({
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
}) {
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
    const { register, unregister, resetField, setValue, getValues } =
        form?.methods ?? {};
    const fields = form?.fields;
    const submitted = form?.methods.formState.isSubmitted ?? false;
    const error = form?.methods.formState.errors[name]?.message;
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
        change(next: FormValue) {
            setValue?.(name, next, {
                shouldDirty: true,
                shouldValidate: submitted,
            });
        },
        blur() {
            setValue?.(name, read(), {
                shouldTouch: true,
                shouldValidate: submitted,
            });
        },
    };
}

/**
 * Parent callbacks are usually inline, so the effect must follow the message
 * rather than callback identity. Otherwise cleanup setState retriggers the effect.
 */
export function useFieldErrorReporter(
    error: string | undefined,
    onFieldError?: (error: string) => void,
    onFieldErrorCleared?: () => void,
) {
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
}

export function FieldError({ id, message }: { id: string; message?: string }) {
    return message ? (
        <p
            id={id}
            role="alert"
            aria-live="polite"
            className="mt-2 text-red-700 text-xs dark:text-red-400"
        >
            {message}
        </p>
    ) : null;
}

export function FormTabErrors({ value }: { value: string }) {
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
        <motion.span
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            data-slot="form-tab-errors"
            className="-ml-1 inline-flex size-4.5 items-center justify-center rounded-full bg-red-600/15 text-red-700 text-xs tabular-nums transition-colors group-hover/tabs-trigger:bg-gray-400/20 group-hover/tabs-trigger:text-inherit group-data-active/tabs-trigger:hidden dark:bg-red-400/15 dark:text-red-300"
        >
            <Tooltip>
                <TooltipTrigger
                    delay={500}
                    render={
                        <span className="inline-flex size-4.5 items-center justify-center">
                            <IconAlertCircle stroke={2} className="size-4" />
                            <span className="sr-only">
                                {count}{" "}
                                {count === 1 ? "field needs" : "fields need"}{" "}
                                attention
                            </span>
                        </span>
                    }
                />

                <TooltipContent>
                    <p>
                        {count} {count === 1 ? "field needs" : "fields need"}{" "}
                        attention
                    </p>
                </TooltipContent>
            </Tooltip>
        </motion.span>
    );
}

export function focusFormError(
    form: FormState,
    selectTab?: (value: string) => void,
) {
    const name = [...form.fields.keys()].find(
        (key) => form.methods.getFieldState(key).invalid,
    );
    const node = name ? form.fields.get(name)?.node : null;
    node?.dispatchEvent(new Event("invalid", { cancelable: true }));
    const tab = node?.closest("[data-form-tab]")?.getAttribute("data-form-tab");
    if (tab) selectTab?.(tab);
    const triggers: HTMLElement[] = [];
    let panel = node?.closest('[role="tabpanel"]');
    while (panel) {
        const id = panel.getAttribute("aria-labelledby");
        const trigger = id ? document.getElementById(id) : null;
        if (trigger) triggers.unshift(trigger);
        panel = panel.parentElement?.closest('[role="tabpanel"]');
    }
    for (const trigger of triggers) trigger.click();
    requestAnimationFrame(() => node?.focus());
}
