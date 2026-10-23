import { Badge } from "@repo/design-system/components/badge";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactNode } from "react";
import { InfoPopover } from "../shared/info-popover";

export interface FieldLayoutProps {
    id: string;
    label: string;
    hint?: string;
    help?: ReactNode;
    showLabel?: boolean;
    optional?: boolean;
    orientation?: "vertical" | "horizontal";
    containerClassName?: string;
    hintClassName?: string;
    children: ReactNode;
}

/** Keeps labels, hints, and control columns aligned across settings field types. */
export function FieldLayout({
    id,
    label,
    hint,
    help,
    showLabel = true,
    optional = false,
    orientation = "vertical",
    containerClassName,
    hintClassName,
    children,
}: FieldLayoutProps) {
    const horizontal = orientation === "horizontal";
    const Comp = horizontal ? "li" : "div";
    const description = hint && (
        <p
            id={`${id}-hint`}
            className={cn("text-kumo-subtle text-sm leading-5", hintClassName)}
        >
            {hint}
        </p>
    );

    return (
        <Comp
            className={cn(
                "relative min-w-0",
                horizontal
                    ? "flex flex-col gap-x-6 gap-y-2 py-6 sm:flex-row sm:items-center"
                    : showLabel && "space-y-1",
                containerClassName,
            )}
            data-orientation={orientation}
        >
            <div
                className={cn(
                    "flex gap-1",
                    showLabel ? "min-h-5" : "sr-only",
                    horizontal
                        ? "min-w-0 flex-col items-start gap-0.5 sm:w-64 sm:shrink-0 md:w-86"
                        : "items-center",
                )}
            >
                <div className="flex items-center gap-1">
                    <label
                        htmlFor={id}
                        className="flex items-center gap-0.5 font-semibold text-[#32373d] text-sm dark:text-foreground"
                    >
                        {label}
                        {optional && (
                            <Badge
                                variant="secondary"
                                className="text-gray-500"
                            >
                                Optional
                            </Badge>
                        )}
                    </label>
                    {showLabel && help && (
                        <InfoPopover title={label}>{help}</InfoPopover>
                    )}
                </div>
                {horizontal && description}
            </div>
            {horizontal ? (
                <div className="w-full min-w-0 space-y-1 sm:max-w-lg">
                    {children}
                </div>
            ) : (
                children
            )}
            {!horizontal && description}
        </Comp>
    );
}
