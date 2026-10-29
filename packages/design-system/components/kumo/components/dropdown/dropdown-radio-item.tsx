import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import type * as React from "react";

import { cn } from "../../utils/cn";
import { type DropdownMenuIcon, renderDropdownMenuIcon } from "./dropdown-icon";

const DropdownMenuRadioItem = ({
    className,
    children,
    inset,
    icon: IconComponent,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.RadioItem> & {
    inset?: boolean;
    icon?: DropdownMenuIcon;
}) => (
    <DropdownMenuPrimitive.RadioItem
        ref={ref}
        className={cn(
            "relative flex cursor-default items-center rounded-md px-2 py-1.5 text-base outline-hidden select-none",
            "data-highlighted:bg-kumo-tint data-disabled:pointer-events-none data-disabled:opacity-50",
            inset && "pl-8",
            className,
        )}
        {...props}
    >
        {IconComponent && renderDropdownMenuIcon(IconComponent)}
        {children}
    </DropdownMenuPrimitive.RadioItem>
);

DropdownMenuRadioItem.displayName = "DropdownMenuRadioItem";

export { DropdownMenuRadioItem };
