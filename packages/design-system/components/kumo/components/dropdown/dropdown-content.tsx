import { Menu as DropdownMenuPrimitive } from "@base-ui/react/menu";
import type * as React from "react";

import { cn } from "../../utils/cn";
import {
    type PortalContainer,
    usePortalContainer,
} from "../../utils/portal-provider";

const DropdownMenuContent = ({
    className,
    sideOffset = 8,
    children,
    container: containerProp,
    ref,
    ...props
}: React.ComponentPropsWithRef<typeof DropdownMenuPrimitive.Positioner> & {
    /**
     * Container element for the portal. Use this to render the dropdown inside
     * a Shadow DOM or custom container. Overrides `KumoPortalProvider` context.
     * @default document.body (or KumoPortalProvider container if set)
     */
    container?: PortalContainer;
}) => {
    const contextContainer = usePortalContainer();
    const container = containerProp ?? contextContainer ?? undefined;

    return (
        <DropdownMenuPrimitive.Portal container={container}>
            <DropdownMenuPrimitive.Positioner
                ref={ref}
                sideOffset={sideOffset}
                {...props}
            >
                <DropdownMenuPrimitive.Popup
                    className={cn(
                        "bg-kumo-control text-kumo-default overflow-hidden",
                        "ring-kumo-line rounded-lg shadow-lg ring",
                        "min-w-36 p-1.5",
                        "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
                        "data-[side=bottom]:slide-in-from-top-2",
                        "data-[side=left]:slide-in-from-right-2",
                        "data-[side=right]:slide-in-from-left-2",
                        "data-[side=top]:slide-in-from-bottom-2",
                        "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
                        className,
                    )}
                >
                    {children}
                </DropdownMenuPrimitive.Popup>
            </DropdownMenuPrimitive.Positioner>
        </DropdownMenuPrimitive.Portal>
    );
};

export { DropdownMenuContent };
