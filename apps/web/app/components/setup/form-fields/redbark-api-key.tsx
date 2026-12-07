"use client";

import { Button } from "@repo/design-system/components/button";
import { Field, FieldError } from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { Spinner } from "@repo/design-system/components/spinner";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { IconCheck, IconX } from "@tabler/icons-react";
import type { JSX } from "react";
import { useEffect, useId } from "react";
import { useController } from "react-hook-form";
import { useSetupStore } from "@/app/state/setup";
import type { OpenSetupStatus } from "@/lib/setup/client";
import { useRedbarkValidation } from "@/lib/setup/use-redbark-validation";
import { useSetup } from "../context";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

/**
 * Validates the Redbark key and blocks progression until verification succeeds.
 *
 * @param props - The field's label, form controller and error reset callback.
 */
export const RedbarkApiKeyField = ({
    label,
    control,
    clearErrors,
}: CommonFieldProps): JSX.Element => {
    const id = useId();
    const { status, refreshStatus } = useSetup();
    const { field, fieldState } = useController({
        name: "redbarkApiKey",
        control,
    });
    const value = field.value ?? "";
    const validation = useRedbarkValidation(value, status, refreshStatus);
    const { valid, pending, error, invalidate } = validation;
    const invalid = fieldState.invalid || !!error;
    const { errorAnimationRef } = useFieldErrorAnimation<HTMLDivElement>(
        control,
        invalid,
    );

    // Disable progression while the key is invalid or still being verified
    useEffect(() => {
        useSetupStore.getState().setNextButtonDisabled(!valid || pending);

        return () => useSetupStore.getState().setNextButtonDisabled(false);
    }, [valid, pending]);

    return (
        <Field data-invalid={invalid} className="flex w-full flex-col gap-1">
            <FieldLabel id={id} label={label} />

            <div
                ref={errorAnimationRef}
                className="animate__animated relative h-9"
            >
                <Input
                    {...field}
                    id={id}
                    value={value}
                    type="password"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    disabled={status.redbarkManaged}
                    className="peer z-20 bg-field-solid ps-20 pe-8 font-[GeistMono,ui-monospace,SFMono-Regular,Roboto_Mono,Menlo,Monaco,Liberation_Mono,DejaVu_Sans_Mono,Courier_New,monospace]!"
                    onChange={(event) => {
                        invalidate();
                        clearErrors("redbarkApiKey");
                        field.onChange(
                            event.target.value.replace(/^rbk_live_/, ""),
                        );
                    }}
                    aria-invalid={invalid}
                    aria-describedby={`${id}-help ${id}-error`}
                />

                <span
                    className={cn(
                        "inset-s-0 pointer-events-none absolute inset-y-0 z-30 flex items-center justify-center ps-3 text-sm peer-disabled:opacity-50",
                        font.GeistMono.className,
                    )}
                >
                    rbk_live_
                </span>

                <span className="inset-e-2.5 pointer-events-none absolute inset-y-0 z-30 flex items-center justify-center ps-3 text-sm">
                    <ValidationIcon validation={validation} />
                </span>

                <div
                    className={cn(
                        "pointer-events-none absolute -inset-px z-10 rounded-xl bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] select-none peer-[aria-invalid=true]:opacity-100",
                        invalid && "opacity-100",
                    )}
                    aria-hidden={true}
                    data-slot="input-border"
                />
            </div>

            <ValidationFeedback
                id={id}
                status={status}
                value={value}
                validation={validation}
                fieldError={fieldState.error?.message}
            />
        </Field>
    );
};

type Validation = ReturnType<typeof useRedbarkValidation>;

const ValidationIcon = ({
    validation: { pending, valid, error },
}: {
    validation: Validation;
}) => {
    if (pending) return <Spinner className="size-4 text-primary" />;
    if (valid)
        return <IconCheck className="size-4 text-green-500" stroke={2} />;

    return error ? <IconX className="size-4 text-red-500" stroke={2} /> : null;
};

const ValidationFeedback = ({
    id,
    status,
    value,
    validation: { pending, valid, error, validate },
    fieldError,
}: {
    id: string;
    status: OpenSetupStatus;
    value: string;
    validation: Validation;
    fieldError?: string;
}) => {
    const message = error || fieldError;

    return (
        <>
            <p id={`${id}-help`} className="mt-2 text-sm text-gray-500">
                {status.redbarkManaged
                    ? "This key is managed by the server environment. Validate the configured key to continue."
                    : status.redbarkConfigured
                      ? "Leave blank to validate the saved key, or enter a replacement."
                      : "Enter your key, then validate it to continue."}
            </p>

            <Button
                variant="secondary"
                type="button"
                disabled={pending || (!value && !status.redbarkConfigured)}
                onClick={validate}
            >
                {pending ? "Validating API key…" : "Validate API key"}
            </Button>

            {valid && (
                <p role="status" className="text-sm text-green-700">
                    API key verified.
                </p>
            )}

            {message && (
                <FieldError id={`${id}-error`} errors={[{ message }]} />
            )}
        </>
    );
};
