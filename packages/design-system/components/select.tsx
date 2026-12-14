"use client";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import {
    IconCheck,
    IconChevronDown,
    type TablerIcon,
} from "@tabler/icons-react";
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

export const SELECT_ITEM_CLASSNAME: string = BaseSelectItem({ children: null })
    .props.className;

export type SelectItemProps = SelectPrimitive.Item.Props & {
    indicator?: TablerIcon;
    textClassName?: string;
};

export function SelectItem({
    className,
    children,
    indicator,
    textClassName,
    ...props
}: SelectItemProps) {
    const Indicator = indicator ?? IconCheck;

    return (
        <SelectPrimitive.Item
            data-slot="select-item"
            data-haptic="selection"
            className={cn(
                SELECT_ITEM_CLASSNAME,
                "cursor-pointer text-base transition-colors",
                className,
            )}
            {...props}
        >
            <SelectPrimitive.ItemText
                className={cn(
                    "flex flex-1 shrink-0 gap-2 whitespace-nowrap",
                    textClassName,
                )}
            >
                {children}
            </SelectPrimitive.ItemText>

            <SelectPrimitive.ItemIndicator
                render={
                    <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />
                }
            >
                <Indicator className="pointer-events-none" />
            </SelectPrimitive.ItemIndicator>
        </SelectPrimitive.Item>
    );
}

export function SelectContent({
    position,
    className,
    ...props
}: React.ComponentProps<typeof BaseSelectContent> & {
    position?: "popper" | "item-aligned";
}) {
    return (
        <BaseSelectContent
            alignItemWithTrigger={position !== "popper"}
            className={cn("min-w-fit p-1", className)}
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
    return (
        <div
            data-slot="input-container"
            className={cn("group relative h-9 w-full", containerClassName)}
        >
            <BaseSelectTrigger
                className={cn(
                    "peer group/select-trigger relative z-20 h-[inherit] w-full border border-gray-300/80 text-black transition-[border-color,box-shadow,background-color] duration-200 data-placeholder:text-slate-400 [&>svg:last-child]:hidden",
                    "rounded-lg px-3.5 py-0 text-[16px] placeholder:text-sm md:text-base",
                    "w-full min-w-0 bg-white text-base font-medium data-placeholder:text-muted-foreground",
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
                    "pointer-events-none absolute -inset-px z-10 bg-red-600/80 opacity-0 backdrop-blur-sm transition-[opacity,background-color] select-none peer-aria-invalid:opacity-100",
                    appearance === "auth" ? "rounded-md" : "rounded-[15px]",
                )}
            />
        </div>
    );
}
