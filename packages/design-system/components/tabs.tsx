"use client";

import type * as React from "react";

import { cn } from "../lib/utils";
import {
    TabsList as BaseTabsList,
    TabsTrigger as BaseTabsTrigger,
} from "./ui/tabs";

export { Tabs, TabsContent, tabsListVariants } from "./ui/tabs";

export const TabsList = ({
    className,
    variant,
    containerClassName,
    ...props
}: React.ComponentProps<typeof BaseTabsList> & {
    containerClassName?: string;
}) => {
    return (
        <div
            className={cn(
                "relative flex h-auto w-full flex-1 flex-wrap items-end justify-between gap-4 bg-transparent p-0 before:absolute before:inset-x-0 before:-bottom-px before:h-px before:bg-border",
                containerClassName,
            )}
        >
            <BaseTabsList
                variant={variant ?? "line"}
                className={cn(
                    "h-[unset]! w-fit items-end justify-start",
                    className,
                )}
                {...props}
            />
        </div>
    );
};

export const TabsTrigger = ({
    className,
    ...props
}: React.ComponentProps<typeof BaseTabsTrigger>) => {
    return (
        <BaseTabsTrigger
            data-haptic="selection"
            className={cn(
                "max-w-fit gap-2 px-6 text-[15px]! font-semibold transition-all hover:bg-accent hover:text-foreground data-active:bg-transparent data-active:text-primary data-active:shadow-none data-active:after:bg-primary data-active:hover:bg-accent",
                "[&>svg:first-child]:size-4.5 [&>svg:first-child]:opacity-60 [&>svg:first-child]:transition-opacity [&>svg:first-child]:group-data-active/tabs-trigger:opacity-100",
                "group/tabs-trigger not-data-active:has-data-[slot='form-tab-errors']:bg-red-600/5 not-data-active:has-data-[slot='form-tab-errors']:text-red-900/70 not-data-active:has-data-[slot='form-tab-errors']:hover:bg-accent not-data-active:has-data-[slot='form-tab-errors']:hover:text-black",
                className,
            )}
            {...props}
        />
    );
};
