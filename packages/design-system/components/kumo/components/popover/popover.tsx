import { Popover as PopoverBase } from "@base-ui/react/popover";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../../utils/cn";
import {
    type PortalContainer,
    usePortalContainer,
} from "../../utils/portal-provider";
import type { KumoPopoverVariantsProps } from "./popover.variants";
import { KUMO_POPOVER_DEFAULT_VARIANTS } from "./popover.variants";

// ============================================================================
// Popover Root
// ============================================================================

type BasePopoverRootProps = ComponentPropsWithoutRef<typeof PopoverBase.Root>;

export type PopoverRootProps = BasePopoverRootProps;

function PopoverRoot({ children, ...props }: PopoverRootProps) {
    return <PopoverBase.Root {...props}>{children}</PopoverBase.Root>;
}

PopoverRoot.displayName = "Popover";

// ============================================================================
// Popover Trigger
// ============================================================================

type BasePopoverTriggerProps = ComponentPropsWithoutRef<
    typeof PopoverBase.Trigger
>;

export type PopoverTriggerProps = BasePopoverTriggerProps & {
    /**
     * @deprecated Use the `render` prop instead.
     * @example `<Popover.Trigger render={<Button />}>Open</Popover.Trigger>` instead of `<Popover.Trigger asChild><Button>Open</Button></Popover.Trigger>`
     */
    asChild?: boolean;
};

function PopoverTrigger({
    children,
    className,
    asChild,
    render,
    ...props
}: PopoverTriggerProps) {
    // Support both render prop (preferred) and deprecated asChild pattern
    // When using asChild, children IS the render element, so don't pass it as children
    const resolvedRender =
        render ??
        (asChild ? (children as BasePopoverTriggerProps["render"]) : undefined);

    return (
        <PopoverBase.Trigger
            className={className}
            render={resolvedRender}
            {...props}
        >
            {asChild ? undefined : children}
        </PopoverBase.Trigger>
    );
}

PopoverTrigger.displayName = "Popover.Trigger";

// ============================================================================
// Popover Content
// ============================================================================

/** Alignment options for popover positioning */
type PopoverAlign = "start" | "center" | "end";

type BasePopoverPositionerProps = ComponentPropsWithoutRef<
    typeof PopoverBase.Positioner
>;

/**
 * Popover content panel props.
 *
 * @example
 * ```tsx
 * <Popover.Content side="top" align="start" sideOffset={12}>
 *   <p>Popover body</p>
 * </Popover.Content>
 * ```
 */
export type PopoverContentProps = KumoPopoverVariantsProps & {
    /**
     * An element to position the popup against.
     * By default, the popup will be positioned against the trigger.
     *
     * Accepts a DOM element, a ref to a DOM element, a virtual element
     * (object with a `getBoundingClientRect` method), or a function
     * returning any of these.
     *
     * This is useful when the popover trigger and the desired anchor point
     * are in different component trees, or when positioning against a
     * coordinate (e.g., a `DOMRect` from `getBoundingClientRect()`).
     *
     * @example Virtual element (e.g., anchoring to a DOMRect)
     * ```tsx
     * <Popover open={open} onOpenChange={setOpen}>
     *   <Popover.Content anchor={{ getBoundingClientRect: () => anchorRect }}>
     *     <p>Anchored content</p>
     *   </Popover.Content>
     * </Popover>
     * ```
     */
    anchor?: BasePopoverPositionerProps["anchor"];
    /**
     * How to align the popover relative to the trigger.
     * @default "center"
     */
    align?: PopoverAlign;
    /**
     * Distance between the trigger and the popover in pixels.
     * @default 8
     */
    sideOffset?: number;
    /**
     * Additional offset along the alignment axis in pixels.
     * @default 0
     */
    alignOffset?: number;
    /**
     * Determines which CSS `position` property to use.
     * Use "fixed" when the popover needs to escape stacking contexts (e.g., inside sticky headers).
     * @default "absolute"
     */
    positionMethod?: "absolute" | "fixed";
    /** Additional CSS classes merged via `cn()`. */
    className?: string;
    /** Content to render inside the popover. */
    children?: ReactNode;
    /**
     * Container element for the portal. Use this to render the popover inside
     * a Shadow DOM or custom container. Overrides `KumoPortalProvider` context.
     * @default document.body (or KumoPortalProvider container if set)
     */
    container?: PortalContainer;
};

function PopoverContent({
    children,
    side = KUMO_POPOVER_DEFAULT_VARIANTS.side,
    align = "center",
    sideOffset = 8,
    alignOffset = 0,
    positionMethod = "absolute",
    anchor,
    className,
    container: containerProp,
}: PopoverContentProps) {
    const contextContainer = usePortalContainer();
    const container = containerProp ?? contextContainer ?? undefined;

    return (
        <PopoverBase.Portal container={container}>
            <PopoverBase.Positioner
                anchor={anchor}
                align={align}
                alignOffset={alignOffset}
                side={side}
                sideOffset={sideOffset}
                positionMethod={positionMethod}
            >
                <PopoverBase.Popup
                    className={cn(
                        "bg-kumo-base text-kumo-default flex origin-(--transform-origin) flex-col rounded-lg px-4 py-3 text-sm",
                        "shadow-kumo-tip-shadow outline-kumo-fill shadow-lg outline",
                        "transition-[transform,scale,opacity] duration-150",
                        "data-starting-style:scale-90 data-starting-style:opacity-0",
                        "data-ending-style:scale-90 data-ending-style:opacity-0",
                        "data-instant:duration-0",
                        "kumo-popover-popup",
                        className,
                    )}
                >
                    <PopoverBase.Arrow
                        className={cn(
                            "flex",
                            "data-[side=bottom]:-top-2",
                            "data-[side=left]:-right-3.25 data-[side=left]:rotate-90",
                            "data-[side=right]:-left-3.25 data-[side=right]:-rotate-90",
                            "data-[side=top]:-bottom-2 data-[side=top]:rotate-180",
                        )}
                    >
                        <ArrowSvg />
                    </PopoverBase.Arrow>
                    {children}
                </PopoverBase.Popup>
            </PopoverBase.Positioner>
        </PopoverBase.Portal>
    );
}

PopoverContent.displayName = "Popover.Content";

// ============================================================================
// Popover Title
// ============================================================================

type BasePopoverTitleProps = ComponentPropsWithoutRef<typeof PopoverBase.Title>;

export type PopoverTitleProps = BasePopoverTitleProps;

function PopoverTitle({ className, ...props }: PopoverTitleProps) {
    return (
        <PopoverBase.Title
            className={cn("m-0 text-base leading-6 font-medium", className)}
            {...props}
        />
    );
}

PopoverTitle.displayName = "Popover.Title";

// ============================================================================
// Popover Description
// ============================================================================

type BasePopoverDescriptionProps = ComponentPropsWithoutRef<
    typeof PopoverBase.Description
>;

export type PopoverDescriptionProps = BasePopoverDescriptionProps;

function PopoverDescription({ className, ...props }: PopoverDescriptionProps) {
    return (
        <PopoverBase.Description
            className={cn(
                "text-kumo-subtle m-0 text-base leading-6",
                className,
            )}
            {...props}
        />
    );
}

PopoverDescription.displayName = "Popover.Description";

// ============================================================================
// Popover Close
// ============================================================================

type BasePopoverCloseProps = ComponentPropsWithoutRef<typeof PopoverBase.Close>;

export type PopoverCloseProps = BasePopoverCloseProps & {
    /**
     * @deprecated Use the `render` prop instead.
     * @example `<Popover.Close render={<Button />}>Close</Popover.Close>` instead of `<Popover.Close asChild><Button>Close</Button></Popover.Close>`
     */
    asChild?: boolean;
};

function PopoverClose({
    children,
    className,
    asChild,
    render,
    ...props
}: PopoverCloseProps) {
    // Support both render prop (preferred) and deprecated asChild pattern
    // When using asChild, children IS the render element, so don't pass it as children
    const resolvedRender =
        render ??
        (asChild ? (children as BasePopoverCloseProps["render"]) : undefined);

    return (
        <PopoverBase.Close
            className={className}
            render={resolvedRender}
            {...props}
        >
            {asChild ? undefined : children}
        </PopoverBase.Close>
    );
}

PopoverClose.displayName = "Popover.Close";

// ============================================================================
// Arrow SVG
// ============================================================================

/**
 * Arrow SVG with three paths for proper border rendering in both light and dark modes.
 * This approach matches Base UI's popover/tooltip implementation.
 *
 * The three paths are:
 * 1. ArrowFill - The main arrow body, matches popover background
 * 2. ArrowOuterStroke - Border visible in light mode only (transparent in dark)
 * 3. ArrowInnerStroke - Border visible in dark mode only (transparent in light)
 *
 * This is necessary because the outer and inner stroke paths have different geometries,
 * and using both ensures the arrow border aligns perfectly with the popover's outline
 * in both color modes.
 *
 * @see https://base-ui.com/react/components/popover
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

// ============================================================================
// Compound Component Export
// ============================================================================

/**
 * Popover component for displaying accessible popup content anchored to a trigger.
 *
 * @example
 * ```tsx
 * <Popover>
 *   <Popover.Trigger render={<Button>Open</Button>} />
 *   <Popover.Content>
 *     <Popover.Title>Notifications</Popover.Title>
 *     <Popover.Description>You are all caught up!</Popover.Description>
 *   </Popover.Content>
 * </Popover>
 * ```
 *
 * @see https://base-ui.com/react/components/popover
 */
type PopoverComponent = typeof PopoverRoot & {
    Trigger: typeof PopoverTrigger;
    Content: typeof PopoverContent;
    Title: typeof PopoverTitle;
    Description: typeof PopoverDescription;
    Close: typeof PopoverClose;
};

const Popover = Object.assign(PopoverRoot, {
    Trigger: PopoverTrigger,
    Content: PopoverContent,
    Title: PopoverTitle,
    Description: PopoverDescription,
    Close: PopoverClose,
}) as PopoverComponent;

// Export sub-components for direct access and type inference
export {
    Popover,
    PopoverClose,
    PopoverContent,
    PopoverDescription,
    PopoverRoot,
    PopoverTitle,
    PopoverTrigger,
};
