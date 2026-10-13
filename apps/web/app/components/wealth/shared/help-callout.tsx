"use client";

import { Button } from "@repo/design-system/components/button";
import {
    Popover,
    PopoverClose,
    PopoverContent,
    PopoverDescription,
    PopoverTitle,
    PopoverTrigger,
} from "@repo/design-system/components/popover";
import { cn } from "@repo/design-system/lib/utils";
import {
    IconHelpCircle,
    IconHelpFilled,
    IconInfoCircle,
    IconX,
} from "@tabler/icons-react";
import type { ComponentProps } from "react";

export { Popover as HelpCallout };

type StyledProps<T extends React.ElementType> = Omit<
    ComponentProps<T>,
    "className"
> & { className?: string };

/** An accessible help trigger; callers provide a label describing the topic. */
export function HelpCalloutTrigger({
    className,
    children = <IconInfoCircle className="size-4" aria-hidden="true" />,
    ...props
}: StyledProps<typeof PopoverTrigger>) {
    return (
        <PopoverTrigger
            type="button"
            className={cn(
                "relative -my-3.5 ml-0 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-kumo-subtle transition-[background-color,color] after:absolute after:-inset-2 after:content-[''] hover:bg-kumo-tint hover:text-kumo-default focus-visible:outline-2 focus-visible:outline-primary",
                className,
            )}
            {...props}
        >
            {children}
        </PopoverTrigger>
    );
}

export function HelpCalloutContent({
    className,
    ...props
}: StyledProps<typeof PopoverContent>) {
    return (
        <PopoverContent
            align="start"
            className={cn(
                "z-[60] w-80 max-w-[calc(100vw-2rem)] gap-1.5 p-4",
                className,
            )}
            {...props}
        />
    );
}

export function HelpCalloutHeader({
    className,
    ...props
}: ComponentProps<"div">) {
    return (
        <div
            className={cn("flex items-start justify-between gap-3", className)}
            {...props}
        />
    );
}

export function HelpCalloutTitle({
    className,
    ...props
}: StyledProps<typeof PopoverTitle>) {
    return (
        <PopoverTitle
            className={cn(
                "flex items-center gap-1.5 font-semibold text-base!",
                className,
            )}
            {...props}
        />
    );
}

export function HelpCalloutDescription({
    className,
    ...props
}: StyledProps<typeof PopoverDescription>) {
    return (
        <PopoverDescription
            className={cn(
                "text-kumo-subtle text-sm leading-4.5 tracking-normal",
                className,
            )}
            {...props}
        />
    );
}

export function HelpCalloutClose({
    className,
    ...props
}: StyledProps<typeof PopoverClose>) {
    return (
        <PopoverClose
            render={<Button variant="ghost" size="icon" />}
            aria-label="Close explanation"
            className={cn(
                "-my-3.5 -mr-3.5 size-10 shrink-0 text-kumo-subtle transition-colors hover:bg-red-50 hover:text-red-600",
                className,
            )}
            {...props}
        >
            <IconX className="size-4" strokeWidth={3} aria-hidden="true" />
        </PopoverClose>
    );
}
