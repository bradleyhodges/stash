import type * as React from "react";

import { cn } from "../lib/utils";
import {
    DropdownMenuCheckboxItem as BaseDropdownMenuCheckboxItem,
    DropdownMenuContent as BaseDropdownMenuContent,
    DropdownMenuItem as BaseDropdownMenuItem,
} from "./ui/dropdown-menu";

export {
    DropdownMenu,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuPortal,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuSeparator,
    DropdownMenuShortcut,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from "./ui/dropdown-menu";

export const DropdownMenuContent = ({
    className,
    ...props
}: React.ComponentProps<typeof BaseDropdownMenuContent>) => {
    return (
        <BaseDropdownMenuContent
            className={cn(
                "**:data-[slot='dropdown-menu-checkbox-item-indicator']:text-primary",
                className,
            )}
            {...props}
        />
    );
};

export const DropdownMenuCheckboxItem = ({
    className,
    ...props
}: React.ComponentProps<typeof BaseDropdownMenuCheckboxItem>) => {
    return (
        <BaseDropdownMenuCheckboxItem
            className={cn(
                "min-h-6 cursor-pointer px-3 py-1.5 text-base font-medium transition-all", // hover:bg-primary/10 hover:text-primary data-highlighted:bg-primary/10 data-highlighted:text-primary
                className,
            )}
            {...props}
        />
    );
};
export const DropdownMenuItem = ({
    className,
    variant = "default",
    ...props
}: Omit<React.ComponentProps<typeof BaseDropdownMenuItem>, "variant"> & {
    variant?: "default" | "destructive" | "optimistic";
}) => {
    return (
        <BaseDropdownMenuItem
            className={cn(
                "data-[variant=optimistic]:text-primary data-[variant=optimistic]:focus:bg-primary/10 data-[variant=optimistic]:focus:text-primary dark:data-[variant=optimistic]:focus:bg-primary/20 data-[variant=optimistic]:*:[svg]:text-primary",
                className,
            )}
            data-variant={variant}
            {...props}
        />
    );
};
