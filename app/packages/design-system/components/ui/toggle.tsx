"use client";

import { cn } from "@repo/design-system/lib/utils";
import { Toggle as TogglePrimitive } from "radix-ui";
import * as React from "react";
import { type ToggleVariantProps, toggleVariants } from "./toggle.variants";

function Toggle({
    className,
    variant,
    size,
    ...props
}: React.ComponentProps<typeof TogglePrimitive.Root> & ToggleVariantProps) {
    return (
        <TogglePrimitive.Root
            data-slot="toggle"
            data-haptic="selection"
            className={cn(toggleVariants({ variant, size, className }))}
            {...props}
        />
    );
}

export { Toggle };
