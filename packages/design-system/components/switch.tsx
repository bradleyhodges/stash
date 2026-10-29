"use client";

import type * as React from "react";

import { cn } from "../lib/utils";
import { Switch as BaseSwitch } from "./ui/switch";

export function Switch({
    className,
    ...props
}: React.ComponentProps<typeof BaseSwitch>) {
    return (
        <BaseSwitch
            data-haptic="light"
            className={cn(
                "cursor-pointer not-disabled:hover:shadow-md **:data-[slot=switch-thumb]:transition-all data-unchecked:bg-gray-300! data-unchecked:hover:bg-gray-400/80!",
                className,
            )}
            {...props}
        />
    );
}
