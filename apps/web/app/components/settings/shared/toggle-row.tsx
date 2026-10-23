"use client";

import { Badge } from "@repo/design-system/components/badge";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { cn } from "@repo/design-system/lib/utils";
import { useId } from "react";
import { FormCheckbox } from "../../wealth/forms/form-checkbox";
import { InfoPopover } from "../../wealth/shared/info-popover";

export function ToggleRow({
    label,
    description,
    checked,
    onChange,
    disabled,
    help,
    orientation = "vertical",
    required,
    advanced = false,
    containerClassName,
}: {
    label: string;
    description: string;
    checked: boolean;
    onChange: (value: boolean) => void;
    disabled?: boolean;
    help?: string;
    orientation?: "vertical" | "horizontal";
    required?: boolean;
    advanced?: boolean;
    containerClassName?: string;
}) {
    const checkboxId = useId();
    if (orientation === "horizontal")
        return (
            <FormCheckbox
                id={checkboxId}
                label={label}
                hint={description}
                help={help}
                checked={checked}
                onCheckedChange={onChange}
                disabled={disabled}
                required={required}
                orientation={orientation}
                containerClassName={cn(
                    "break-words [overflow-wrap:anywhere]",
                    containerClassName,
                )}
                className="size-4! shrink-0 grow-0"
                advanced={advanced}
            />
        );

    return (
        <div
            className={cn(
                "flex items-start justify-between gap-5 border-kumo-line border-b py-4 last:border-0",
                containerClassName,
            )}
        >
            <div>
                <div className="flex items-center gap-1">
                    <label
                        htmlFor={checkboxId}
                        className="flex cursor-pointer items-start gap-3 font-medium text-sm"
                    >
                        <Checkbox
                            id={checkboxId}
                            checked={checked}
                            onCheckedChange={onChange}
                            disabled={disabled}
                            required={required}
                            className="mt-0.5 size-4! min-h-[unset]! shrink-0 grow-0"
                        />

                        <span>
                            {label}
                            {advanced && (
                                <Badge variant="destructive">Advanced</Badge>
                            )}
                            <span className="mt-1 block max-w-xl font-normal text-kumo-subtle text-sm leading-5">
                                {description}
                            </span>
                        </span>
                    </label>

                    {help && <InfoPopover title={label}>{help}</InfoPopover>}
                </div>
            </div>
        </div>
    );
}
