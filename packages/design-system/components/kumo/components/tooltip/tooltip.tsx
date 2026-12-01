import { Tooltip as TooltipBase } from "@base-ui/react/tooltip";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../../utils/cn";
import {
    type PortalContainer,
    usePortalContainer,
} from "../../utils/portal-provider";

// Tooltip retains its side prop as a type-only compatibility API.
export type KumoTooltipSide = "top" | "bottom" | "left" | "right";

export interface KumoTooltipVariantsProps {
    /**
     * Preferred side of the trigger to render the tooltip.
     * - `"top"` — Tooltip appears above the trigger
     * - `"bottom"` — Tooltip appears below the trigger
     * - `"left"` — Tooltip appears to the left of the trigger
     * - `"right"` — Tooltip appears to the right of the trigger
     * @default "top"
     */
    side?: KumoTooltipSide;
}

export const TooltipProvider = TooltipBase.Provider;

type BaseTooltipProps = ComponentPropsWithoutRef<typeof TooltipBase.Root>;

type TriggerProps = ComponentPropsWithoutRef<typeof TooltipBase.Trigger>;

/** Alignment options for tooltip positioning. Source: PositionerProps["align"] */
type TooltipAlign = "start" | "center" | "end";

/**
 * Tooltip component props.
 *
 * @example
 * ```tsx
 * <Tooltip content="Add new item" render={<Button shape="square" icon={PlusIcon} />}>
 *   Add
 * </Tooltip>
 * ```
 */
export type TooltipProps = BaseTooltipProps &
    KumoTooltipVariantsProps & {
        /**
         * Alignment on the axis perpendicular to `side`.
         * - `"start"` — Align to the start edge
         * - `"center"` — Center-aligned
         * - `"end"` — Align to the end edge
         */
        align?: TooltipAlign;
        /**
         * @deprecated Use the `render` prop instead.
         * @example `<Tooltip render={<Button />}>Label</Tooltip>` instead of `<Tooltip asChild><Button>Label</Button></Tooltip>`
         */
        asChild?: boolean;
        /** Additional CSS classes merged via `cn()`. */
        className?: string;
        /** Content to display inside the tooltip popup. */
        content: ReactNode;
        /**
         * Container element for the portal. Use this to render the tooltip inside
         * a Shadow DOM or custom container. Overrides `KumoPortalProvider` context.
         * @default document.body (or KumoPortalProvider container if set)
         */
        container?: PortalContainer;
        /**
         * How long to wait before closing the tooltip. Specified in milliseconds.
         * @default 0
         */
        closeDelay?: number;
        /**
         * How long to wait before opening the tooltip. Specified in milliseconds.
         * @default 600
         */
        delay?: number;
        /**
         * Element to render as the tooltip trigger. Children are passed to this element.
         * @example `<Tooltip content="Save" render={<Button />}>Save</Tooltip>`
         */
        render?: TriggerProps["render"];
    };

/**
 * Accessible popup that shows additional information on hover/focus.
 * Wrap your app or section with `<TooltipProvider>` to enable delay grouping.
 *
 * @example
 * ```tsx
 * <Tooltip content="Save changes" render={<Button variant="primary" />}>
 *   Save
 * </Tooltip>
 * ```
 */
export function Tooltip({
    content,
    children,
    align,
    asChild,
    render,
    side,
    className,
    container: containerProp,
    closeDelay,
    delay,
    ...props
}: TooltipProps) {
    const contextContainer = usePortalContainer();
    const container = containerProp ?? contextContainer ?? undefined;

    // Support both render prop (preferred) and deprecated asChild pattern
    // When using asChild, children IS the render element, so don't pass it as children
    const resolvedRender =
        render ?? (asChild ? (children as TriggerProps["render"]) : undefined);
    const shouldUseRender = resolvedRender !== undefined;

    return (
        <TooltipBase.Root {...props}>
            <TooltipBase.Trigger
                closeDelay={closeDelay}
                delay={delay}
                className={cn(
                    // Defensive resets when rendering as button wrapper (not render/asChild)
                    // These prevent global button styles from polluting the trigger
                    // Consumer styles passed via className will override these (tailwind-merge)
                    !shouldUseRender &&
                        "m-0 inline-flex h-auto min-h-0 items-center border-none bg-transparent p-0 leading-0 shadow-none",
                    // Tooltip triggers are disclosure elements, not actions — override
                    // cursor: pointer (e.g. from Button used via render prop) so the
                    // trigger doesn't appear clickable
                    "cursor-default",
                    className,
                )}
                render={resolvedRender}
            >
                {asChild && render === undefined
                    ? undefined
                    : (children as ReactNode)}
            </TooltipBase.Trigger>
            <TooltipBase.Portal container={container}>
                <TooltipBase.Positioner
                    align={align}
                    side={side}
                    sideOffset={10}
                >
                    <TooltipBase.Popup
                        className={cn(
                            "bg-kumo-base text-kumo-default flex origin-(--transform-origin) flex-col rounded-md px-2.5 py-1.5 text-sm",
                            "shadow-kumo-tip-shadow outline-kumo-fill shadow-lg outline",
                            "transition-[transform,scale,opacity] duration-150",
                            "data-starting-style:scale-90 data-starting-style:opacity-0",
                            "data-ending-style:scale-90 data-ending-style:opacity-0",
                            "data-instant:duration-0",
                            "kumo-tooltip-popup",
                        )}
                    >
                        <TooltipBase.Arrow
                            className={cn(
                                "flex",
                                "data-[side=bottom]:-top-2",
                                "data-[side=left]:-right-3.25 data-[side=left]:rotate-90",
                                "data-[side=right]:-left-3.25 data-[side=right]:-rotate-90",
                                "data-[side=top]:-bottom-2 data-[side=top]:rotate-180",
                            )}
                        >
                            <ArrowSvg />
                        </TooltipBase.Arrow>
                        {content}
                    </TooltipBase.Popup>
                </TooltipBase.Positioner>
            </TooltipBase.Portal>
        </TooltipBase.Root>
    );
}

/**
 * Arrow SVG with three paths for proper border rendering in both light and dark modes.
 * This approach matches Base UI's tooltip implementation.
 *
 * The three paths are:
 * 1. ArrowFill - The main arrow body, matches tooltip background
 * 2. ArrowOuterStroke - Border visible in light mode only (transparent in dark)
 * 3. ArrowInnerStroke - Border visible in dark mode only (transparent in light)
 *
 * This is necessary because the outer and inner stroke paths have different geometries,
 * and using both ensures the arrow border aligns perfectly with the tooltip's outline
 * in both color modes.
 *
 * @see https://base-ui.com/react/components/tooltip
 */
function ArrowSvg(props: React.ComponentProps<"svg">) {
    return (
        <svg
            width="20"
            height="10"
            viewBox="0 0 20 10"
            fill="none"
            aria-hidden="true"
            focusable="false"
            {...props}
        >
            <path
                d="M9.66 2.6L4.81 6.97C4.07 7.63 3.12 8 2.13 8H0V10H20V8H18.53C17.55 8 16.59 7.63 15.86 6.97L11 2.6C10.622 2.26 10.04 2.26 9.66 2.6Z"
                className="fill-kumo-base"
            />
            <path
                d="M9 1.86C9.76 1.17 10.91 1.17 11.67 1.86L16.53 6.23C17.08 6.73 17.79 7 18.53 7L15.89 7L11 2.6C10.622 2.26 10.04 2.26 9.66 2.6L4.78 7L2.13 7C2.87 7 3.59 6.73 4.14 6.23L9 1.86Z"
                className="fill-kumo-tip-shadow"
            />
            <path
                d="M10.33 3.35L5.48 7.72C4.56 8.54 3.37 9 2.13 9H0V8H2.13C3.12 8 4.07 7.63 4.81 6.97L9.66 2.6C10.04 2.26 10.622 2.26 11 2.6L15.86 6.97C16.59 7.63 17.55 8 18.53 8H20V9H18.53C17.3 9 16.11 8.54 15.19 7.72L10.33 3.35Z"
                className="fill-kumo-tip-stroke"
            />
        </svg>
    );
}
