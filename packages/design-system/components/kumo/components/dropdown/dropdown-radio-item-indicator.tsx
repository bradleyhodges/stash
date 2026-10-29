import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import { CheckIcon as Check } from "@phosphor-icons/react";
import type * as React from "react";

import { cn } from "../../utils/cn";

const DropdownMenuRadioItemIndicator = ({
    className,
    children,
    ref,
    ...props
}: React.ComponentPropsWithRef<
    typeof DropdownMenuPrimitive.RadioItemIndicator
>) => (
    <DropdownMenuPrimitive.RadioItemIndicator
        ref={ref}
        className={cn("ml-auto", className)}
        {...props}
    >
        {children ?? <Check className="h-4 w-4" />}
    </DropdownMenuPrimitive.RadioItemIndicator>
);

DropdownMenuRadioItemIndicator.displayName = "DropdownMenuRadioItemIndicator";

export { DropdownMenuRadioItemIndicator };
