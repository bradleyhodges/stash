"use client";

import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import { type ComponentProps, type ReactNode, useId } from "react";
import { InfoPopover } from "../shared/info-popover";
import { DateInput } from "./date-input";

type FieldControl = { id: string; "aria-describedby"?: string };
type FieldProps = Omit<ComponentProps<typeof Input>, "children"> & {
    onValueChange?: (value: string) => void;
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    containerClassName?: string;
    children?: ReactNode | ((control: FieldControl) => ReactNode);
};

export function Field({
    label,
    hint,
    help,
    showLabel = true,
    icon,
    className,
    containerClassName,
    children,
    id: providedId,
    ...props
}: FieldProps) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const control = { id, "aria-describedby": hint ? `${id}-hint` : undefined };
    return (
        <div
            className={cn(
                "relative",
                showLabel && "space-y-1.5",
                containerClassName,
            )}
        >
            <div
                className={cn(
                    "flex items-center gap-1",
                    showLabel ? "min-h-7" : "h-0!",
                )}
            >
                <label
                    htmlFor={id}
                    className={cn(
                        "font-medium text-sm",
                        !showLabel && "sr-only",
                    )}
                >
                    {label}
                </label>

                {showLabel && help && (
                    <InfoPopover title={label}>{help}</InfoPopover>
                )}
            </div>

            {icon && icon}

            {children ? (
                typeof children === "function" ? (
                    children(control)
                ) : (
                    children
                )
            ) : props.type === "date" ? (
                <DateInput
                    {...props}
                    {...control}
                    label={label}
                    className={className}
                />
            ) : (
                <Input
                    {...control}
                    className={cn("h-11 text-[16px]!", className)}
                    {...props}
                />
            )}

            {hint && (
                <p
                    id={`${id}-hint`}
                    className="text-kumo-subtle text-sm leading-5"
                >
                    {hint}
                </p>
            )}
        </div>
    );
}
