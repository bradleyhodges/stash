import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import { CheckIcon as Check } from "@phosphor-icons/react";
import * as React from "react";

import { cn } from "../../utils/cn";
import { useLinkComponent } from "../../utils/link-provider";
import {
    dropdownVariants,
    type KumoDropdownVariant,
} from "./dropdown.variants";
import { type DropdownMenuIcon, renderDropdownMenuIcon } from "./dropdown-icon";

/**
 * DropdownMenuItem - a single actionable item within a dropdown menu.
 *
 * For navigation links, use `DropdownMenu.LinkItem` instead.
 *
 * @example
 * ```tsx
 * <DropdownMenu.Item>Edit</DropdownMenu.Item>
 * <DropdownMenu.Item icon={CopyIcon}>Duplicate</DropdownMenu.Item>
 * <DropdownMenu.Item variant="danger">Delete</DropdownMenu.Item>
 * ```
 */
const DropdownMenuItem = ({
    className,
    inset,
    icon: IconComponent,
    children,
    selected,
    render,
    href,
    variant = "default",
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.Item> & {
    inset?: boolean;
    icon?: DropdownMenuIcon;
    selected?: boolean;
    /**
     * @deprecated Use `DropdownMenu.LinkItem` instead for navigation links.
     * This prop will be removed in a future major version.
     */
    href?: string;
    variant?: KumoDropdownVariant;
}) => {
    const LinkComponent = useLinkComponent();

    const innerContent = React.useMemo(
        () => (
            <>
                {IconComponent && renderDropdownMenuIcon(IconComponent)}
                {children}
                {selected && (
                    <span className="inline-flex">
                        <Check />
                    </span>
                )}
            </>
        ),
        [IconComponent, children, selected],
    );

    const linkContent = React.useMemo(() => {
        if (!href) return undefined;

        const isExternal = /^(https?:)?\/\//.test(href);
        const styles = cn(
            "flex items-center",
            variant === "danger" &&
                "text-kumo-danger data-highlighted:bg-kumo-danger/5 data-highlighted:text-kumo-danger",
        );

        if (isExternal) {
            return (
                <a
                    className={cn(styles, "w-full text-inherit! no-underline!")}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => event.stopPropagation()}
                >
                    {innerContent}
                </a>
            );
        }

        return (
            <LinkComponent
                className={cn(styles, "w-full text-inherit! no-underline!")}
                href={href}
                to={href}
                onClick={(event) => event.stopPropagation()}
            >
                {innerContent}
            </LinkComponent>
        );
    }, [href, innerContent, variant, LinkComponent]);

    const useRenderProp = href || render;

    return (
        <DropdownMenuPrimitive.Item
            ref={ref}
            className={cn(
                "focus:text-kumo-default focus:ring-kumo-focus/50 focus-visible:ring-kumo-brand data-highlighted:bg-kumo-overlay relative flex cursor-default items-center rounded-md px-2 py-1.5 text-base outline-hidden select-none focus-visible:ring-2 data-disabled:pointer-events-none data-disabled:opacity-50",
                inset && "pl-8",
                dropdownVariants({ variant }),
                className,
            )}
            render={href ? linkContent : render}
            {...props}
        >
            {useRenderProp ? undefined : innerContent}
        </DropdownMenuPrimitive.Item>
    );
};

DropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName;

export { DropdownMenuItem };
