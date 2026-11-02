import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import type * as React from "react";

import { cn } from "../../utils/cn";

const DropdownMenuSeparator = ({
    className,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.Separator>) => (
    <DropdownMenuPrimitive.Separator
        ref={ref}
        className={cn("bg-kumo-hairline -mx-1 my-1 h-px", className)}
        {...props}
    />
);

DropdownMenuSeparator.displayName = DropdownMenuPrimitive.Separator.displayName;

export { DropdownMenuSeparator };
