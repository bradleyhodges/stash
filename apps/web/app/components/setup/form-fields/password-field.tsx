"use client";

import { Field, FieldError } from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import { Button } from "@repo/design-system/components/kumo/components/button";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconEye, IconEyeOff } from "@tabler/icons-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useController } from "react-hook-form";
import zxcvbn from "zxcvbn";
import type { FormSchema } from "@/app/schemas/setup/form";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

type InputFieldName = {
    [Key in keyof FormSchema]-?: NonNullable<FormSchema[Key]> extends
        | string
        | number
        ? Key
        : never;
}[keyof FormSchema];

export const PasswordField = ({
    label,
    control,
    name,
    optional = false,
    advanced = false,
    help,
    helpLabel,
    checkPasswordStrength = true,
    clearErrors,
    ...props
}: {
    name: InputFieldName;
    checkPasswordStrength?: boolean;
} & CommonFieldProps &
    Omit<React.ComponentProps<typeof Input>, "name" | "value">) => {
    const id = useId();
    const [isVisible, setIsVisible] = useState<boolean>(false);
    const timeout = useRef<NodeJS.Timeout | null>(null);
    const { field, fieldState } = useController({ name, control });
    const { errorAnimationRef, stopErrorAnimation } =
        useFieldErrorAnimation<HTMLDivElement>(control, fieldState.invalid);
    const password = field.value as string | undefined;

    // Once the password is revealed, hide it again after 20 seconds
    useEffect(() => {
        if (isVisible) {
            timeout.current = setTimeout(() => {
                setIsVisible(false);
            }, 10000);
        }

        return () => clearTimeout(timeout.current as NodeJS.Timeout);
    }, [isVisible, timeout]);

    const strength = useMemo(() => {
        if (!checkPasswordStrength || !password) return null;

        return /.{8,}/.test(password)
            ? zxcvbn(password)
            : {
                  score: 0,
                  feedback: ["Password must be at least 8 characters long"],
              };
    }, [checkPasswordStrength, password]);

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

            <div ref={errorAnimationRef} className="animate__animated relative">
                <Input
                    {...props}
                    {...field}
                    onChange={(event) => {
                        const value = event.target.value;
                        clearErrors(name);
                        field.onChange(value);
                        props?.onChange?.(event);
                    }}
                    ref={(element) => {
                        field.ref(element);
                        errorAnimationRef.current = element;
                    }}
                    id={id}
                    aria-invalid={fieldState.invalid}
                    aria-describedby={`${id}-error`}
                    className={cn(props.className, "animate__animated")}
                    data-1p-ignore={undefined}
                    data-bwignore={undefined}
                    onKeyDown={() => {
                        clearErrors(name);
                        stopErrorAnimation();
                    }}
                    type={isVisible ? "text" : "password"}
                />
                <div
                    className="absolute top-0 right-0 z-20 h-9 w-11 border-l border-l-kumo-line transition-opacity duration-100 peer-data-[removing=true]/input:border-kumo-line/40!"
                    data-slot="end-children"
                >
                    <Tooltip>
                        <TooltipTrigger delay={400}>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                data-slot="end-children-button"
                                className={cn(
                                    "group mt-px flex h-8.5 w-11 items-center justify-center rounded-r-xl rounded-l-none border-0! p-0 pr-1 hover:border-0!",
                                )}
                                aria-controls="password"
                                aria-label={
                                    isVisible
                                        ? "Hide password"
                                        : "Show password"
                                }
                                aria-pressed={isVisible}
                                onClick={() => setIsVisible(!isVisible)}
                            >
                                {isVisible ? (
                                    <IconEyeOff
                                        stroke={2}
                                        aria-hidden="true"
                                        size={16}
                                    />
                                ) : (
                                    <IconEye
                                        stroke={2}
                                        aria-hidden="true"
                                        size={16}
                                    />
                                )}
                            </Button>
                        </TooltipTrigger>

                        <TooltipContent className="px-2 py-1 text-xs">
                            {isVisible ? "Hide password" : "Show password"}
                        </TooltipContent>
                    </Tooltip>
                </div>
            </div>

            {checkPasswordStrength && (
                <div className="w-full px-0.5">
                    {/* Password strength indicator */}
                    <div
                        aria-label="Password strength"
                        aria-valuemax={4}
                        aria-valuemin={0}
                        aria-valuenow={strength?.score}
                        className="pointer-events-none flex h-1 w-full flex-row items-center gap-1 rounded-full"
                        role="progressbar"
                        tabIndex={-1}
                    >
                        {Array.from({ length: 4 }).map((_, index) => {
                            const segmentValid =
                                index + 1 <= Number(strength?.score);

                            return (
                                <div
                                    // biome-ignore lint/suspicious/noArrayIndexKey: Literally the only possible way there is to do it
                                    key={index}
                                    className="h-1 w-1/4 overflow-hidden rounded-full bg-border"
                                >
                                    <div
                                        className={cn(
                                            "h-full w-full rounded-full transition-all duration-500 ease-out",
                                            getStrengthColor(
                                                Number(strength?.score),
                                                password?.length ?? 0,
                                            ),
                                            segmentValid
                                                ? "opacity-100"
                                                : "opacity-0",
                                        )}
                                    />
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {fieldState.invalid && (
                <FieldError
                    errors={[
                        fieldState.error?.message
                            ? { message: fieldState.error.message }
                            : undefined,
                    ]}
                    id={`${id}-error`}
                />
            )}
        </Field>
    );
};

const getStrengthColor = (score: number, length: number) => {
    if (score === 0 || length === 0) return "bg-border";
    if (score <= 1) return "bg-red-500";
    if (score <= 2) return "bg-orange-500";
    if (score === 3) return "bg-amber-500";
    return "bg-emerald-500";
};
