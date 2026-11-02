"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useRender } from "@base-ui/react/use-render";
import * as React from "react";

import { cn } from "../lib/utils";
import {
    Popover as BasePopover,
    PopoverContent as BasePopoverContent,
} from "./ui/popover";

export {
    PopoverDescription,
    PopoverHeader,
    PopoverTitle,
    PopoverTrigger,
} from "./ui/popover";

export const PopoverClose = PopoverPrimitive.Close;

const AnchorContext = React.createContext<{
    anchor: HTMLDivElement | null;
    setAnchor: React.Dispatch<React.SetStateAction<HTMLDivElement | null>>;
} | null>(null);

export function Popover(props: React.ComponentProps<typeof BasePopover>) {
    const [anchor, setAnchor] = React.useState<HTMLDivElement | null>(null);
    const context = React.useMemo(() => ({ anchor, setAnchor }), [anchor]);

    return (
        <AnchorContext.Provider value={context}>
            <BasePopover {...props} />
        </AnchorContext.Provider>
    );
}

/** A non-interactive anchor; the trigger remains responsible for opening the popup. */
export function PopoverAnchor({
    render,
    ref,
    ...props
}: useRender.ComponentProps<"div">) {
    const anchor = React.useContext(AnchorContext);

    return useRender({
        defaultTagName: "div",
        render,
        ref: [anchor?.setAnchor ?? null, ref ?? null],
        props: { "data-slot": "popover-anchor", ...props },
    });
}

export function PopoverContent({
    align = "center",
    alignOffset = 0,
    side = "bottom",
    sideOffset = 4,
    className,
    naked = false,
    ...props
}: React.ComponentProps<typeof BasePopoverContent> & {
    naked?: boolean;
}) {
    const anchor = React.useContext(AnchorContext);
    if (!anchor?.anchor)
        return (
            <BasePopoverContent
                align={align}
                alignOffset={alignOffset}
                side={side}
                sideOffset={sideOffset}
                className={className}
                {...props}
            />
        );

    // Upstream does not expose Positioner.anchor; compose primitives only for explicit anchors.
    return (
        <PopoverPrimitive.Portal>
            <PopoverPrimitive.Positioner
                anchor={anchor.anchor}
                align={align}
                alignOffset={alignOffset}
                side={side}
                sideOffset={sideOffset}
                className="isolate z-50"
            >
                <PopoverPrimitive.Popup
                    data-slot="popover-content"
                    className={cn(
                        !naked &&
                            "z-50 flex w-72 origin-(--transform-origin) flex-col gap-4 rounded-md bg-popover p-4 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
                        className,
                    )}
                    {...props}
                />
            </PopoverPrimitive.Positioner>
        </PopoverPrimitive.Portal>
    );
}
