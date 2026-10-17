"use client";

import { Badge } from "@repo/design-system/components/badge";
import type { CalendarProps } from "@repo/design-system/components/calendar";
import { Input } from "@repo/design-system/components/input";
import { cn } from "@repo/design-system/lib/utils";
import { type ComponentProps, type ReactNode, useId } from "react";
import { InfoPopover } from "../shared/info-popover";
import { DateInput } from "./date-input";

type FieldControl = { id: string; "aria-describedby"?: string };
type InputFieldProps = Omit<ComponentProps<typeof Input>, "children"> & {
    onValueChange?: (value: string) => void;
    label: string;
    hint?: string;
    help?: string;
    showLabel?: boolean;
    icon?: ReactNode;
    containerClassName?: string;
    children?: ReactNode | ((control: FieldControl) => ReactNode);
    placeholders?: string[];
    hintClassName?: string;
};
type DateFieldProps = InputFieldProps & {
    type: "date";
    calendarProps?: CalendarProps;
};
type FieldProps = DateFieldProps | InputFieldProps;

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
    required = false,
    placeholders,
    hintClassName,
    ...props
}: FieldProps) {
    const generatedId = useId();
    const id = providedId ?? generatedId;
    const control = { id, "aria-describedby": hint ? `${id}-hint` : undefined };

    return (
        <div
            className={cn(
                "relative",
                showLabel && "space-y-1",
                containerClassName,
            )}
        >
            <div
                className={cn(
                    "flex items-center gap-1",
                    showLabel ? "min-h-5" : "h-0!",
                )}
            >
                <label
                    htmlFor={id}
                    className={cn(
                        "flex flex-row items-center gap-0.5 font-semibold text-[#32373d] text-sm",
                        !showLabel && "sr-only",
                    )}
                >
                    {label}
                    {!required && (
                        <Badge variant="secondary" className="text-gray-500">
                            Optional
                        </Badge>
                    )}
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
                    className={cn("h-9 bg-white", className)}
                />
            ) : (
                <Input
                    placeholders={placeholders}
                    {...control}
                    className={cn("h-9 bg-white", className)}
                    {...props}
                />
            )}

            {hint && (
                <p
                    id={`${id}-hint`}
                    className={cn(
                        "text-kumo-subtle text-sm leading-5",
                        hintClassName,
                    )}
                >
                    {hint}
                </p>
            )}
        </div>
    );
}
