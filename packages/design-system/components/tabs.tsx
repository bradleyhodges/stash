"use client";

import type * as React from "react";
import { cn } from "../lib/utils";
import { TabsTrigger as BaseTabsTrigger } from "./ui/tabs";

export * from "./ui/tabs";

export const TabsTrigger = ({
    className,
    ...props
}: React.ComponentProps<typeof BaseTabsTrigger>) => {
    return (
        <BaseTabsTrigger
            data-haptic="selection"
            className={cn(
                "gap-2 px-6 font-semibold text-[15px]! hover:bg-accent hover:text-foreground data-active:bg-transparent data-active:text-primary data-active:shadow-none data-active:hover:bg-accent data-active:after:bg-primary",
                "[&>svg:first-child]:size-4.5 [&>svg:first-child]:opacity-60 [&>svg:first-child]:transition-opacity [&>svg:first-child]:group-data-active/tabs-trigger:opacity-100",
                className,
            )}
            {...props}
        />
    );
};
