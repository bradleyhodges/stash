"use client";

import { Badge } from "@repo/design-system/components/badge";
import { Checkbox } from "@repo/design-system/components/checkbox";
import { cn } from "@repo/design-system/lib/utils";
import { type ReactElement, useId } from "react";
import { FormCheckbox } from "../../wealth/forms/form-checkbox";
import { InfoPopover } from "../../wealth/shared/info-popover";

export const ToggleRow = ({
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
}): ReactElement => {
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
                    "[overflow-wrap:anywhere] break-words",
                    containerClassName,
                )}
                className="size-4! shrink-0 grow-0"
                advanced={advanced}
            />
        );

    return (
        <div
            className={cn(
                "flex items-start justify-between gap-5 border-b border-kumo-line py-4 last:border-0",
                containerClassName,
            )}
        >
            <div>
                <div className="flex items-center gap-1">
                    <label
                        htmlFor={checkboxId}
                        className="flex cursor-pointer items-start gap-3 text-sm font-medium"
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

                            <span
                                className="mt-1 block max-w-xl text-sm leading-5 font-normal text-kumo-subtle"
                                data-slot="description"
                            >
                                {description}
                            </span>
                        </span>
                    </label>

                    {help && <InfoPopover title={label}>{help}</InfoPopover>}
                </div>
            </div>
        </div>
    );
};
