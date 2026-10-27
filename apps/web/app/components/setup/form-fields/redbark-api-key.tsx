"use client";

import { Field, FieldError } from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { Spinner } from "@repo/design-system/components/spinner";
import { font } from "@repo/design-system/fonts";
import { cn } from "@repo/design-system/lib/utils";
import { type ErrorCode, ErrorMessages } from "@repo/shared/errors";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useId, useState, useTransition } from "react";
import { useController } from "react-hook-form";
import { toast } from "sonner";
import { validateRedbarkApiKey } from "@/app/actions/setup/validateRedbarkApiKey";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

export const RedbarkApiKeyField = ({
    label,
    control,
    optional = false,
    advanced = false,
    help,
    helpLabel,
    onSuccess,
    isValid,
    onClear,
    onInvalid,
    clearErrors,
    ...props
}: CommonFieldProps &
    Omit<React.ComponentProps<typeof Input>, "name" | "value"> & {
        onSuccess?: (value: string) => void;
        isValid?: boolean;
        onClear?: () => void;
        onInvalid?: (error: string) => void;
    }) => {
    const id = useId();
    const [isPending, startTransition] = useTransition();
    const [valid, setValid] = useState<true | false | null>(
        isValid ? true : null,
    );
    const { field, fieldState } = useController({
        name: "redbarkApiKey",
        control,
    });
    const { errorAnimationRef, restartErrorAnimation } =
        useFieldErrorAnimation<HTMLDivElement>(control, fieldState.invalid);

    const handleAction = (value: string) => {
        setValid(null);

        // startTransition keeps the UI responsive while the server runs
        startTransition(async () => {
            toast.promise(
                () =>
                    validateRedbarkApiKey(`rbk_live_${value}`).then(
                        (result) => {
                            setValid(result.success);
                            if (result.success) {
                                onSuccess?.(value);
                            } else {
                                restartErrorAnimation();
                                onInvalid?.(
                                    ErrorMessages[result.error as ErrorCode] ??
                                        "Unknown error",
                                );
                            }
                            return result.success;
                        },
                    ),
                {
                    loading: "Validating Redbark API key...",
                    success: "Redbark API key is valid",
                    error: "Invalid Redbark API key",
                },
            );
        });
    };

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

            <div
                ref={errorAnimationRef}
                className="animate__animated relative h-9"
            >
                <Input
                    {...props}
                    {...field}
                    id={id}
                    className={cn(
                        "peer z-20 bg-white ps-20 pe-8 font-[GeistMono,ui-monospace,SFMono-Regular,Roboto_Mono,Menlo,Monaco,Liberation_Mono,DejaVu_Sans_Mono,Courier_New,monospace]!",
                        props?.className,
                    )}
                    onChange={(e) => {
                        clearErrors("redbarkApiKey");
                        const value = e.target.value;

                        // Drop the prefix from the value
                        const valueWithoutPrefix = value
                            .replace("rbk_live_", "")
                            // Remove any non-alphanumeric or underscore characters
                            ?.replace(/[^a-zA-Z0-9_]/g, "")
                            // Remove any leading or trailing underscores
                            ?.replace(/^_+|_+$/g, "");

                        field.onChange(valueWithoutPrefix);

                        // If the value is empty, clear the field
                        if (valueWithoutPrefix === "") {
                            onClear?.();
                            setValid(null);
                        } else {
                            handleAction(valueWithoutPrefix);
                        }
                    }}
                    aria-invalid={fieldState.invalid || valid === false}
                    aria-describedby={`${id}-error`}
                    onKeyDown={() => {
                        clearErrors("redbarkApiKey");
                    }}
                />
                <span
                    className={cn(
                        "pointer-events-none absolute inset-y-0 start-0 z-30 flex items-center justify-center ps-3 text-sm peer-disabled:opacity-50",
                        font.GeistMono.className,
                    )}
                >
                    rbk_live_
                </span>

                <span
                    className={cn(
                        "pointer-events-none absolute inset-y-0 end-2.5 z-30 flex items-center justify-center ps-3 text-sm peer-disabled:opacity-50",
                        font.GeistMono.className,
                    )}
                >
                    {isPending ? (
                        <Spinner className="size-4 text-primary" />
                    ) : valid === true ? (
                        <IconCheck
                            className="size-4 text-green-500"
                            stroke={2}
                        />
                    ) : (
                        <IconX className="size-4 text-red-500" stroke={2} />
                    )}
                </span>

                <div
                    className={cn(
                        "pointer-events-none absolute -inset-px z-10 select-none rounded-[12px] bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] peer-[aria-invalid=true]:opacity-100",
                        fieldState.invalid && "opacity-100",
                    )}
                    aria-hidden={true}
                    data-slot="input-border"
                />
            </div>

            {fieldState.invalid && (
                <FieldError errors={[fieldState.error]} id={`${id}-error`} />
            )}
        </Field>
    );
};
