import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import type * as React from "react";

import { cn } from "../../utils/cn";

const DropdownMenuLabel = ({
    className,
    inset,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.GroupLabel> & {
    inset?: boolean;
}) => (
    <DropdownMenuPrimitive.GroupLabel
        ref={ref}
        className={cn(
            "px-2 py-1.5 text-base font-semibold",
            inset && "pl-8",
            className,
        )}
        {...props}
    />
);

DropdownMenuLabel.displayName = DropdownMenuPrimitive.GroupLabel.displayName;

export { DropdownMenuLabel };
