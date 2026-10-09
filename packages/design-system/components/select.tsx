"use client";
import { IconChevronDown } from "@tabler/icons-react";
import type * as React from "react";
import { cn } from "../lib/utils";
import {
    SelectContent as BaseSelectContent,
    SelectItem as BaseSelectItem,
    SelectTrigger as BaseSelectTrigger,
} from "./ui/select";

export type { SelectRootProps } from "@base-ui/react/select";

export * from "./ui/select";

export function SelectItem({
    className,
    ...props
}: React.ComponentProps<typeof BaseSelectItem>) {
    return (
        <BaseSelectItem
            data-haptic="selection"
            className={cn("cursor-pointer transition-colors", className)}
            {...props}
        />
    );
}

export function SelectContent({
    position,
    ...props
}: React.ComponentProps<typeof BaseSelectContent> & {
    position?: "popper" | "item-aligned";
}) {
    return (
        <BaseSelectContent
            alignItemWithTrigger={position !== "popper"}
            {...props}
        />
    );
}

export function SelectTrigger({
    appearance,
    arrowClassName,
    containerClassName,
    className,
    children,
    ...props
}: React.ComponentProps<typeof BaseSelectTrigger> & {
    appearance?: "default" | "auth" | "compact";
    arrowClassName?: string;
    containerClassName?: string;
}) {
    if (!appearance && !arrowClassName && !containerClassName) {
        return (
            <BaseSelectTrigger className={className} {...props}>
                {children}
            </BaseSelectTrigger>
        );
    }
    return (
        <div
            data-slot="input-container"
            className={cn(
                "group relative w-full",
                appearance === "compact" ? "h-10.5" : "h-13",
                containerClassName,
            )}
        >
            <BaseSelectTrigger
                className={cn(
                    "peer group/select-trigger relative z-20 h-[inherit] w-full transition-[border-color,box-shadow,background-color] duration-200 data-placeholder:text-slate-400 [&>svg:last-child]:hidden",
                    appearance === "auth"
                        ? "rounded-md bg-transparent px-3 py-1 text-base"
                        : "rounded-xl border-slate-300 bg-white focus-visible:ring-ring",
                    appearance !== "auth" &&
                        (appearance === "compact"
                            ? "px-3.5 py-1 text-base"
                            : "p-4 text-[16px] md:text-lg"),
                    className,
                )}
                {...props}
            >
                {children}
                <span aria-hidden="true">
                    <IconChevronDown
                        className={cn(
                            "size-4 shrink-0 opacity-50 transition-transform duration-200 group-aria-expanded/select-trigger:rotate-180 motion-reduce:transition-none",
                            arrowClassName,
                        )}
                    />
                </span>
            </BaseSelectTrigger>
            <div
                aria-hidden="true"
                data-slot="input-border"
                className={cn(
                    "pointer-events-none absolute -inset-px z-10 select-none bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] peer-aria-invalid:opacity-100",
                    appearance === "auth" ? "rounded-md" : "rounded-[15px]",
                )}
            />
        </div>
    );
}
