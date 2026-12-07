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
import { IconInfoCircle, IconX } from "@tabler/icons-react";
import type { ComponentProps, ReactElement } from "react";

export { Popover as HelpCallout };

type StyledProps<T extends React.ElementType> = Omit<
    ComponentProps<T>,
    "className"
> & { className?: string };

/** An accessible help trigger; callers provide a label describing the topic. */
export const HelpCalloutTrigger = ({
    className,
    children = <IconInfoCircle className="size-4" aria-hidden="true" />,
    ...props
}: StyledProps<typeof PopoverTrigger>): ReactElement => {
    return (
        <PopoverTrigger
            type="button"
            className={cn(
                "relative -my-3.5 ml-0 flex size-7.5! min-h-0! min-w-0! shrink-0 items-center justify-center rounded-full p-0! text-kumo-subtle transition-[background-color,color] focus-visible:outline-2 focus-visible:outline-primary",
                "after:absolute after:-inset-2 after:min-w-0 after:shrink-0 after:content-[''] hover:bg-gray-300/50 hover:text-kumo-default",
                className,
            )}
            {...props}
        >
            {children}
        </PopoverTrigger>
    );
};

export const HelpCalloutContent = ({
    className,
    ...props
}: StyledProps<typeof PopoverContent>): ReactElement => {
    return (
        <PopoverContent
            align="start"
            className={cn(
                "z-60 w-80 max-w-[calc(100vw-2rem)] gap-1.5 p-4",
                className,
            )}
            {...props}
        />
    );
};

export const HelpCalloutHeader = ({
    className,
    ...props
}: ComponentProps<"div">): ReactElement => {
    return (
        <div
            className={cn("flex items-start justify-between gap-3", className)}
            {...props}
        />
    );
};

export const HelpCalloutTitle = ({
    className,
    ...props
}: StyledProps<typeof PopoverTitle>): ReactElement => {
    return (
        <PopoverTitle
            className={cn(
                "flex items-center gap-1.5 text-base! font-semibold",
                className,
            )}
            {...props}
        />
    );
};

export const HelpCalloutDescription = ({
    className,
    ...props
}: StyledProps<typeof PopoverDescription>): ReactElement => {
    return (
        <PopoverDescription
            className={cn(
                "text-sm leading-4.5 tracking-normal text-kumo-subtle",
                className,
            )}
            {...props}
        />
    );
};

export const HelpCalloutClose = ({
    className,
    "aria-label": label = "Close explanation",
    ...props
}: StyledProps<typeof PopoverClose>): ReactElement => {
    return (
        <PopoverClose
            render={
                <Button variant="ghost" shape="square" aria-label={label} />
            }
            className={cn(
                "-my-3.5 -mr-3.5 size-10 shrink-0 text-kumo-subtle transition-colors hover:bg-red-50 hover:text-red-600",
                className,
            )}
            {...props}
        >
            <IconX className="size-4" strokeWidth={3} aria-hidden="true" />
        </PopoverClose>
    );
};
