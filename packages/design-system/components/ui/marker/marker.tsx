import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type { VariantProps } from "class-variance-authority";
import { cn } from "cn";
import type * as React from "react";

import { markerVariants } from "./variants";

/** Render the marker with the caller's chosen element and visual separator. */
const Marker = ({
    className,
    variant = "default",
    render,
    ...props
}: useRender.ComponentProps<"div"> & VariantProps<typeof markerVariants>) => {
    return useRender({
        defaultTagName: "div",
        props: mergeProps<"div">(
            {
                className: cn(markerVariants({ variant, className })),
            },
            props,
        ),
        render,
        state: {
            slot: "marker",
            variant,
        },
    });
};

/** Keep the decorative icon out of the marker's accessible name. */
const MarkerIcon = ({ className, ...props }: React.ComponentProps<"span">) => {
    return (
        <span
            data-slot="marker-icon"
            aria-hidden="true"
            className={cn(
                "size-4 shrink-0 [&_svg:not([class*='size-'])]:size-4",
                className,
            )}
            {...props}
        />
    );
};

/** Render the marker's visible text and links. */
const MarkerContent = ({
    className,
    ...props
}: React.ComponentProps<"span">) => {
    return (
        <span
            data-slot="marker-content"
            className={cn(
                "min-w-0 wrap-break-word group-data-[variant=separator]/marker:flex-none group-data-[variant=separator]/marker:text-center *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
                className,
            )}
            {...props}
        />
    );
};

export { Marker, MarkerContent, MarkerIcon };
