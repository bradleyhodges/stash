import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import * as React from "react";

/**
 * Custom Trigger that converts a single child element to the `render` prop
 * to avoid nested button issues with Base UI's Menu.Trigger.
 *
 * When an explicit `render` prop is provided, children are passed through
 * to the rendered element.
 */
const DropdownMenuTrigger = ({
    children,
    render,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.Trigger>) => {
    if (render) {
        return (
            <DropdownMenuPrimitive.Trigger ref={ref} {...props} render={render}>
                {children}
            </DropdownMenuPrimitive.Trigger>
        );
    }

    const childElement = React.isValidElement(children) ? children : null;

    return (
        <DropdownMenuPrimitive.Trigger
            ref={ref}
            {...props}
            {...(childElement && {
                render: childElement as React.ReactElement<
                    Record<string, unknown>
                >,
            })}
        >
            {childElement ? undefined : children}
        </DropdownMenuPrimitive.Trigger>
    );
};

DropdownMenuTrigger.displayName = "DropdownMenuTrigger";

export { DropdownMenuTrigger };
