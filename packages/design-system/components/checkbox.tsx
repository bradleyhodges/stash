"use client";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { IconCheck } from "@tabler/icons-react";
import { cn } from "cn";

export function Checkbox({
    className,
    ...props
}: CheckboxPrimitive.Root.Props) {
    return (
        <CheckboxPrimitive.Root
            data-slot="checkbox"
            data-haptic="light"
            className={cn(
                "peer focus-visible:border-ring focus-visible:ring-ring/50 group-has-focus-visible/field-label:not-data-checked:border-input aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground group-has-focus-visible/field-label:data-checked:border-primary dark:bg-input/30 dark:data-checked:bg-primary dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 relative flex size-4 shrink-0 items-center justify-center rounded-sm border border-gray-300 bg-white shadow-xs transition-all outline-none group-has-focus-visible/field-label:ring-0 group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-3",
                className,
            )}
            {...props}
        >
            <CheckboxPrimitive.Indicator
                data-slot="checkbox-indicator"
                className="grid place-content-center text-white transition-colors [&>svg]:size-3.5"
            >
                <IconCheck className="[&>path]:animate-[drawCheck_0.2s_ease-out_forwards] [&>path]:[stroke-dasharray:24] [&>path]:[stroke-dashoffset:24]" />
            </CheckboxPrimitive.Indicator>
        </CheckboxPrimitive.Root>
    );
}
