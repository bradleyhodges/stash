import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import { CaretRightIcon as CaretRight, type Icon } from "@phosphor-icons/react";
import type * as React from "react";

import { cn } from "../../utils/cn";

const DropdownMenuSubTrigger = ({
    className,
    inset,
    children,
    icon: IconComponent,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.SubmenuTrigger> & {
    inset?: boolean;
    icon?: Icon;
}) => (
    <DropdownMenuPrimitive.SubmenuTrigger
        ref={ref}
        className={cn(
            "flex cursor-default items-center rounded-sm text-base outline-hidden select-none",
            "px-2 py-1.5",
            "focus:bg-kumo-tint focus:ring-kumo-focus/50 focus-visible:ring-kumo-brand focus-visible:ring-2",
            "data-[state=open]:bg-kumo-tint",
            inset && "pl-8",
            className,
        )}
        {...props}
    >
        {IconComponent && <IconComponent className="mr-2 h-4 w-4" />}
        {children}
        <CaretRight className="ml-auto h-4 w-4" />
    </DropdownMenuPrimitive.SubmenuTrigger>
);

DropdownMenuSubTrigger.displayName =
    DropdownMenuPrimitive.SubmenuTrigger.displayName;

export { DropdownMenuSubTrigger };
