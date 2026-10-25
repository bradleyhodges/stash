"use client";

import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import type * as React from "react";
import { cn } from "../lib/utils";
import { type ScrollArea as BaseScrollArea, ScrollBar } from "./ui/scroll-area";

export { ScrollBar } from "./ui/scroll-area";

export function ScrollArea({
    scrollbarGutter,
    scrollFade = true,
    viewportClassName,
    className,
    children,
    ...props
}: React.ComponentProps<typeof BaseScrollArea> & {
    scrollbarGutter?: boolean;
    scrollFade?: boolean;
    viewportClassName?: string;
}) {
    const attributes = {
        "data-scroll-fade": scrollFade ? "" : undefined,
        "data-scrollbar-gutter": scrollbarGutter ? "" : undefined,
    };

    // The upstream composite does not expose its viewport's props.
    return (
        <ScrollAreaPrimitive.Root
            data-slot="scroll-area"
            className={cn("relative", className)}
            {...attributes}
            {...props}
        >
            <ScrollAreaPrimitive.Viewport
                data-slot="scroll-area-viewport"
                className={cn(
                    scrollFade ? "scroll-fade-y!" : "",
                    "size-full rounded-[inherit] outline-none transition-[color,box-shadow] focus-visible:outline-1 focus-visible:ring-3 focus-visible:ring-ring/50",
                    viewportClassName,
                )}
            >
                {children}
            </ScrollAreaPrimitive.Viewport>

            <ScrollBar />

            <ScrollAreaPrimitive.Corner />
        </ScrollAreaPrimitive.Root>
    );
}
