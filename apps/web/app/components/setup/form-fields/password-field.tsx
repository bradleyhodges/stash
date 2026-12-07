"use client";

import { Button } from "@repo/design-system/components/button";
import { Field, FieldError } from "@repo/design-system/components/field";
import { Input } from "@repo/design-system/components/input";
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@repo/design-system/components/tooltip";
import { cn } from "@repo/design-system/lib/utils";
import { IconEye, IconEyeOff } from "@tabler/icons-react";
import { type ReactElement, useEffect, useId, useRef, useState } from "react";
import { useController } from "react-hook-form";
import type { ZXCVBNResult } from "zxcvbn";
import type { FormSchema } from "@/app/schemas/setup/form";
import { type CommonFieldProps, FieldLabel } from "./common";
import { useFieldErrorAnimation } from "./use-field-error-animation";

const PASSWORD_REVEAL_MS = 10_000;
const STRENGTH_SEGMENTS = [1, 2, 3, 4] as const;

type PasswordStrength =
    | ZXCVBNResult
    | {
          score: 0;
          feedback: string[];
      };
type ZxcvbnFn = typeof import("zxcvbn");

// Module-level cache so repeated keystrokes and multiple PasswordFields share one download
let zxcvbnPromise: Promise<ZxcvbnFn> | null = null;

type InputFieldName = {
    [Key in keyof FormSchema]-?: NonNullable<FormSchema[Key]> extends
        | string
        | number
        ? Key
        : never;
}[keyof FormSchema];

/**
 * Connects a setup password field to the form and limits how long it stays visible.
 *
 * @param props - The form binding, display options and input attributes.
 *
 * @returns The password field with its visibility control and optional strength indicator.
 */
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
    Omit<
        React.ComponentProps<typeof Input>,
        "name" | "value"
    >): ReactElement => {
    const id = useId();
    const [isVisible, setIsVisible] = useState<boolean>(false);
    const [strength, setStrength] = useState<PasswordStrength | null>(null);
    const latestPasswordRef = useRef<string | undefined>(undefined);

    const { field, fieldState } = useController({ name, control });
    const { errorAnimationRef, stopErrorAnimation } =
        useFieldErrorAnimation<HTMLDivElement>(control, fieldState.invalid);
    const password = typeof field.value === "string" ? field.value : undefined;
    latestPasswordRef.current = password;

    useEffect(() => {
        if (!isVisible) return;

        const timeout = setTimeout(
            () => setIsVisible(false),
            PASSWORD_REVEAL_MS,
        );

        return () => clearTimeout(timeout);
    }, [isVisible]);

    useEffect(() => {
        if (!checkPasswordStrength || !password) {
            setStrength(null);
            return;
        }

        if (password.length < 12) {
            setStrength({
                score: 0,
                feedback: ["Password must be at least 12 characters long"],
            });
            return;
        }

        let cancelled = false;

        loadZxcvbn()?.then((zxcvbn) => {
            if (!cancelled && latestPasswordRef.current === password)
                setStrength(zxcvbn(password));
        });

        return () => {
            cancelled = true;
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
                    onFocus={(event) => {
                        // Start fetching the chunk in the background as soon as the user focuses
                        if (checkPasswordStrength) void loadZxcvbn();
                        props?.onFocus?.(event);
                    }}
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
                        <TooltipTrigger
                            delay={400}
                            render={
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    data-slot="end-children-button"
                                    className={cn(
                                        "group mt-px flex h-8.5 w-11 items-center justify-center rounded-l-none rounded-r-xl border-0! p-0 pr-1 hover:border-0!",
                                    )}
                                    aria-controls={id}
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
                            }
                        />

                        <TooltipContent className="px-2 py-1 text-xs">
                            {isVisible ? "Hide password" : "Show password"}
                        </TooltipContent>
                    </Tooltip>
                </div>
            </div>

            {checkPasswordStrength && (
                <div className="w-full px-0.5">
                    <div
                        aria-label="Password strength"
                        aria-valuemax={STRENGTH_SEGMENTS.length}
                        aria-valuemin={0}
                        aria-valuenow={strength?.score}
                        className="pointer-events-none flex h-1 w-full flex-row items-center gap-1 rounded-full"
                        role="progressbar"
                        tabIndex={-1}
                    >
                        {STRENGTH_SEGMENTS.map((segment) => {
                            const segmentValid =
                                segment <= Number(strength?.score);

                            return (
                                <div
                                    key={segment}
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

/**
 * Shares the lazy strength-estimator import and allows a fresh attempt after an import
 * failure.
 *
 * @returns The promise for the password-strength estimator.
 */
const loadZxcvbn = (): Promise<ZxcvbnFn> => {
    if (!zxcvbnPromise)
        zxcvbnPromise = import("zxcvbn").then((mod) =>
            typeof mod === "function"
                ? mod
                : (mod as unknown as { default: ZxcvbnFn }).default,
        );
    return zxcvbnPromise;
};

/**
 * Maps evaluated password strength to a progress colour and uses a neutral track for empty
 * input.
 *
 * @param score - The estimator's strength score.
 * @param length - The entered password length.
 *
 * @returns The progress colour class.
 */
const getStrengthColor = (score: number, length: number): string => {
    if (score === 0 || length === 0) return "bg-border";
    if (score <= 1) return "bg-red-500";
    if (score <= 2) return "bg-orange-500";
    if (score === 3) return "bg-amber-500";

    return "bg-emerald-500";
};
