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

export {
    Select,
    SelectGroup,
    SelectLabel,
    SelectScrollDownButton,
    SelectScrollUpButton,
    SelectSeparator,
    SelectValue,
} from "./ui/select";

export function SelectItem({
    className,
    ...props
}: React.ComponentProps<typeof BaseSelectItem>) {
    return (
        <BaseSelectItem
            data-haptic="selection"
            className={cn(
                "cursor-pointer text-base transition-colors",
                className,
            )}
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
    // if (!appearance && !arrowClassName && !containerClassName) {
    //     return (
    //         <BaseSelectTrigger className={cn("h-9", className)} {...props}>
    //             {children}
    //         </BaseSelectTrigger>
    //     );
    // }

    return (
        <div
            data-slot="input-container"
            className={cn("group relative h-9 w-full", containerClassName)}
        >
            <BaseSelectTrigger
                className={cn(
                    "peer group/select-trigger relative z-20 h-[inherit] w-full border border-gray-300/80 text-black transition-[border-color,box-shadow,background-color] duration-200 data-placeholder:text-slate-400 [&>svg:last-child]:hidden",
                    "rounded-lg px-3.5 py-0 text-[16px] placeholder:text-sm md:text-base",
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
