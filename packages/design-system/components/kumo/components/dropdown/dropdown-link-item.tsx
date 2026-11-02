import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import type * as React from "react";

import { cn } from "../../utils/cn";
import {
    dropdownVariants,
    type KumoDropdownVariant,
} from "./dropdown.variants";
import { type DropdownMenuIcon, renderDropdownMenuIcon } from "./dropdown-icon";

/**
 * DropdownMenuLinkItem - a menu item that navigates to a URL.
 *
 * Use this instead of `DropdownMenu.Item` with `href` for navigation links.
 * Provides full control over link attributes like `target` and `rel`.
 *
 * @example
 * ```tsx
 * <DropdownMenu.LinkItem href="/settings">
 *   Settings
 * </DropdownMenu.LinkItem>
 * ```
 */
const DropdownMenuLinkItem = ({
    className,
    inset,
    icon: IconComponent,
    children,
    variant = "default",
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.LinkItem> & {
    inset?: boolean;
    icon?: DropdownMenuIcon;
    variant?: KumoDropdownVariant;
}) => {
    return (
        <DropdownMenuPrimitive.LinkItem
            ref={ref}
            className={cn(
                "relative flex cursor-default items-center rounded-md px-2 py-1.5 text-base outline-hidden select-none",
                "focus:text-kumo-default focus:ring-kumo-focus/50 focus-visible:ring-kumo-brand data-highlighted:bg-kumo-overlay focus-visible:ring-2 data-disabled:pointer-events-none data-disabled:opacity-50",
                "text-inherit no-underline",
                inset && "pl-8",
                dropdownVariants({ variant }),
                className,
            )}
            {...props}
        >
            {IconComponent && renderDropdownMenuIcon(IconComponent)}
            {children}
        </DropdownMenuPrimitive.LinkItem>
    );
};

DropdownMenuLinkItem.displayName = "DropdownMenuLinkItem";

export { DropdownMenuLinkItem };
