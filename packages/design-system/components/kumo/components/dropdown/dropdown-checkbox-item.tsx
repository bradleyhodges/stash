import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import { CheckIcon } from "@phosphor-icons/react";
import type * as React from "react";

import { cn } from "../../utils/cn";

const DropdownMenuCheckboxItem = ({
    className,
    children,
    checked,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.CheckboxItem>) => (
    <DropdownMenuPrimitive.CheckboxItem
        ref={ref}
        className={cn(
            "focus:bg-kumo-tint focus:text-kumo-default focus:ring-kumo-focus/50 focus-visible:ring-kumo-brand relative flex cursor-default items-center rounded-sm py-1.5 pr-2 pl-8 text-base outline-hidden transition-colors select-none focus-visible:ring-2 data-disabled:pointer-events-none data-disabled:opacity-50",
            className,
        )}
        checked={checked}
        {...props}
    >
        <DropdownMenuPrimitive.CheckboxItemIndicator className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center text-inherit">
            <CheckIcon weight="bold" size={12} />
        </DropdownMenuPrimitive.CheckboxItemIndicator>
        {children}
    </DropdownMenuPrimitive.CheckboxItem>
);

DropdownMenuCheckboxItem.displayName =
    DropdownMenuPrimitive.CheckboxItem.displayName;

export { DropdownMenuCheckboxItem };
