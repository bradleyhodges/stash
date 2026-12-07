"use client";

import { Collapsible as CollapsibleBase } from "@base-ui/react/collapsible";
import { Dialog as DialogBase } from "@base-ui/react/dialog";
import {
    CaretRightIcon,
    MagnifyingGlassIcon,
    SidebarSimpleIcon,
    XIcon,
} from "@phosphor-icons/react";
import React, {
    type ComponentPropsWithoutRef,
    type CSSProperties,
    createContext,
    type ReactNode,
    use,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from "react";
import { cn } from "../lib/utils";
import { useLinkComponent } from "../lib/utils/link-provider";
import {
    KUMO_SIDEBAR_DEFAULT_VARIANTS,
    type SidebarSide,
    type SidebarVariant,
} from "./sidebar.variants.ts";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

// ============================================================================
// Constants
// ============================================================================

const SIDEBAR_WIDTH = "16rem";
const SIDEBAR_WIDTH_ICON = "3rem";
const MOBILE_BREAKPOINT = 768;
const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;

/** Compose sidebar sizing and state defaults before caller utilities. */
const SIDEBAR_MENU_BUTTON_CLASSES = (
    size: SidebarMenuButtonSize,
    active?: boolean,
    className?: string,
): string =>
    cn(
        // Layout
        "group/menu-button flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-xl text-[14px] font-medium ring-2 ring-transparent",
        // Sizing
        size === "base" && "min-h-[34px] px-3 py-1.5",
        size === "sm" && "min-h-[28px] px-2 py-1",
        "text-kumo-default",
        "transition-[color,background-color,box-shadow] duration-150 ease-out",
        // Icon color
        "[&>svg]:text-kumo-subtle",
        !active && "hover:bg-kumo-tint",
        // Active state
        active &&
            "bg-gray-200/50 text-blue-600 ring-slate-500/8 hover:bg-blue-600/10 hover:ring-slate-500/15",
        // When a child sub-button is active, don't show active styling on the parent trigger
        "has-[[data-active]]:bg-transparent has-[[data-active]]:hover:bg-kumo-tint",
        // Focus
        "focus-visible:ring-2 focus-visible:ring-kumo-brand",
        // Collapsed: px-2 centers the icon (48px sidebar − 16px content padding = 32px;
        // 32px − 2×8px padding = 16px = icon size). Padding transition keeps it smooth.
        "group-data-[state=collapsed]/sidebar:px-2",
        className,
    );

// ============================================================================
// Mobile detection hook
// ============================================================================

const subscribeToMobileChanges = (onStoreChange: () => void) => {
    if (typeof window === "undefined") return () => {};

    const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
    mql.addEventListener("change", onStoreChange);

    return () => mql.removeEventListener("change", onStoreChange);
};

const getIsMobileSnapshot = () =>
    typeof window !== "undefined" &&
    window.matchMedia(MOBILE_MEDIA_QUERY).matches;

const getServerIsMobileSnapshot = () => false;

const useIsMobile = () =>
    useSyncExternalStore(
        subscribeToMobileChanges,
        getIsMobileSnapshot,
        getServerIsMobileSnapshot,
    );

// ============================================================================
// Context
// ============================================================================

export interface SidebarContextValue {
    state: "expanded" | "collapsed";
    open: boolean;
    setOpen: (open: boolean) => void;
    openMobile: boolean;
    setOpenMobile: (open: boolean) => void;
    isMobile: boolean;
    toggleSidebar: () => void;
    variant: "sidebar" | "floating" | "inset";
    side: "left" | "right";
    collapsible: "icon" | "offcanvas" | "none";
    width: number;
    resizable: boolean;
    minWidth: number;
    maxWidth: number;
    isResizing: boolean;
    setIsResizing: (resizing: boolean) => void;
    setWidth: (width: number) => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

/**
 * Hook to access sidebar state and actions from any descendant component.
 *
 * @example
 * ```tsx
 * const { state, open, toggleSidebar, isMobile } = useSidebar();
 * ```
 *
 * @throws Error if used outside a `Sidebar.Provider`.
 */
export function useSidebar() {
    const context = use(SidebarContext);
    if (!context) {
        throw new Error("useSidebar must be used within a Sidebar.Provider");
    }

    return context;
}

// ============================================================================
// Provider
// ============================================================================

export interface SidebarProviderProps {
    /** Initial open state when uncontrolled. @default true */
    defaultOpen?: boolean;
    /** Controlled open state. */
    open?: boolean;
    /** Callback when open state changes (controlled mode). */
    onOpenChange?: (open: boolean) => void;
    /** Sidebar layout variant. @default "sidebar" */
    variant?: SidebarVariant;
    /** Which side the sidebar is on. @default "left" */
    side?: SidebarSide;
    collapsible?: "icon" | "offcanvas" | "none";
    /** Enable drag-to-resize on the sidebar edge. @default false */
    resizable?: boolean;
    /** Initial width in pixels when resizable. @default 256 */
    defaultWidth?: number;
    /** Minimum width in pixels when resizing. @default 200 */
    minWidth?: number;
    /** Maximum width in pixels when resizing. @default 480 */
    maxWidth?: number;
    /** Callback when width changes during resize. */
    onWidthChange?: (width: number) => void;
    /** Content — typically `<Sidebar>` + main content. */
    children: ReactNode;
    /** Additional CSS classes for the wrapper div. */
    className?: string;
    /** Inline styles for the wrapper div. */
    style?: CSSProperties;
}

/**
 * Sidebar context provider. Manages expand/collapse state and mobile detection.
 * Renders a flex wrapper div with CSS custom properties for sidebar width.
 *
 * @example
 * ```tsx
 * <Sidebar.Provider defaultOpen>
 *   <Sidebar>{...}</Sidebar>
 *   <main className="flex-1">{...}</main>
 * </Sidebar.Provider>
 * ```
 */
const DEFAULT_WIDTH_PX = 256;
const MIN_WIDTH_PX = 200;
const MAX_WIDTH_PX = 480;

function SidebarProvider({
    defaultOpen = true,
    open: openProp,
    onOpenChange: setOpenProp,
    variant = KUMO_SIDEBAR_DEFAULT_VARIANTS.variant,
    side = KUMO_SIDEBAR_DEFAULT_VARIANTS.side,
    collapsible = KUMO_SIDEBAR_DEFAULT_VARIANTS.collapsible,
    resizable = false,
    defaultWidth = DEFAULT_WIDTH_PX,
    minWidth = MIN_WIDTH_PX,
    maxWidth = MAX_WIDTH_PX,
    onWidthChange,
    children,
    className,
    style,
}: SidebarProviderProps) {
    const isMobile = useIsMobile();
    const [openMobile, setOpenMobile] = useState(false);
    const [width, setWidthState] = useState(defaultWidth);
    const [isResizing, setIsResizing] = useState(false);

    const setWidth = useCallback(
        (newWidth: number) => {
            const clamped = Math.min(maxWidth, Math.max(minWidth, newWidth));
            setWidthState(clamped);
            onWidthChange?.(clamped);
        },
        [minWidth, maxWidth, onWidthChange],
    );

    const [_open, _setOpen] = useState(defaultOpen);
    const open = openProp ?? _open;
    const setOpen = useCallback(
        (value: boolean | ((prev: boolean) => boolean)) => {
            const next = typeof value === "function" ? value(open) : value;
            setOpenProp?.(next);
            _setOpen(next);
        },
        [setOpenProp, open],
    );

    const toggleSidebar = useCallback(() => {
        if (isMobile) {
            setOpenMobile((prev) => !prev);
        } else {
            setOpen((prev: boolean) => !prev);
        }
    }, [isMobile, setOpen]);

    const state = open ? "expanded" : "collapsed";

    const sidebarWidthValue = resizable ? `${width}px` : SIDEBAR_WIDTH;

    const contextValue = useMemo<SidebarContextValue>(
        () => ({
            state,
            open,
            setOpen,
            openMobile,
            setOpenMobile,
            isMobile,
            toggleSidebar,
            variant,
            side,
            collapsible,
            width,
            resizable,
            minWidth,
            maxWidth,
            isResizing,
            setIsResizing,
            setWidth,
        }),
        [
            state,
            open,
            setOpen,
            openMobile,
            setOpenMobile,
            isMobile,
            toggleSidebar,
            variant,
            side,
            collapsible,
            width,
            resizable,
            minWidth,
            maxWidth,
            isResizing,
            setIsResizing,
            setWidth,
        ],
    );

    return (
        <SidebarContext.Provider value={contextValue}>
            <div
                data-sidebar-wrapper=""
                data-state={state}
                data-side={side}
                style={
                    {
                        "--sidebar-width": sidebarWidthValue,
                        "--sidebar-width-icon": SIDEBAR_WIDTH_ICON,
                        ...style,
                    } as CSSProperties
                }
                className={cn(
                    "group/sidebar-wrapper flex min-h-svh w-full",
                    "has-data-[variant=inset]:bg-kumo-recessed",
                    isResizing && "select-none",
                    className,
                )}
            >
                {children}
            </div>
        </SidebarContext.Provider>
    );
}

SidebarProvider.displayName = "Sidebar.Provider";

// ============================================================================
// Sidebar Root
// ============================================================================

export interface SidebarRootProps extends ComponentPropsWithoutRef<"aside"> {
    /** Additional CSS classes for the sidebar element. */
    className?: string;
    /** Sidebar content — Header, Content, Footer, etc. */
    children: ReactNode;
}

/**
 * Main sidebar container. Renders as `<aside>` on desktop, Dialog sheet on mobile.
 * Must be used inside `Sidebar.Provider`.
 *
 * @example
 * ```tsx
 * <Sidebar.Provider>
 *   <Sidebar>
 *     <Sidebar.Header>...</Sidebar.Header>
 *     <Sidebar.Content>...</Sidebar.Content>
 *     <Sidebar.Footer>...</Sidebar.Footer>
 *   </Sidebar>
 * </Sidebar.Provider>
 * ```
 */
const SidebarRoot = Object.assign(
    ({
        className,
        children,
        ref,
        ...props
    }: SidebarRootProps & { ref?: React.Ref<HTMLElement> }) => {
        const {
            state,
            isMobile,
            openMobile,
            setOpenMobile,
            side,
            variant,
            collapsible,
            isResizing,
            resizable,
            width,
        } = useSidebar();

        if (collapsible === "none") {
            return (
                <aside
                    ref={ref}
                    data-state="expanded"
                    data-side={side}
                    data-variant={variant}
                    data-sidebar="sidebar"
                    style={{
                        width: "var(--sidebar-width)",
                        minWidth: "var(--sidebar-width)",
                        maxWidth: "var(--sidebar-width)",
                    }}
                    className={cn(
                        "relative flex h-full shrink-0 grow-0 flex-col overflow-hidden bg-kumo-base text-kumo-default",
                        variant === "sidebar" &&
                            (side === "left"
                                ? "border-r border-kumo-hairline"
                                : "border-l border-kumo-hairline"),
                        variant === "floating" &&
                            "m-2 rounded-lg border border-kumo-hairline shadow-lg",
                        className,
                    )}
                    {...props}
                >
                    {children}
                </aside>
            );
        }

        if (isMobile) {
            return (
                <DialogBase.Root open={openMobile} onOpenChange={setOpenMobile}>
                    <DialogBase.Portal>
                        <DialogBase.Backdrop
                            data-sidebar-backdrop=""
                            className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
                        />
                        <DialogBase.Popup
                            data-sidebar-popup=""
                            className={cn(
                                "fixed inset-y-0 z-60 flex w-(--sidebar-width) max-w-[calc(100vw-2rem)] flex-col bg-kumo-base p-0",
                                "duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
                                side === "left" &&
                                    "left-0 data-ending-style:-translate-x-full data-starting-style:-translate-x-full",
                                side === "right" &&
                                    "right-0 data-ending-style:translate-x-full data-starting-style:translate-x-full",
                            )}
                            style={
                                {
                                    "--sidebar-width": `${width}px`,
                                    transitionProperty: "translate, opacity",
                                    transitionTimingFunction:
                                        "cubic-bezier(0.2, 0, 0, 1)",
                                } as CSSProperties
                            }
                        >
                            <DialogBase.Title className="sr-only">
                                Navigation
                            </DialogBase.Title>
                            <DialogBase.Close
                                aria-label="Close navigation"
                                className="absolute top-2 right-2 z-60 flex size-11 items-center justify-center rounded-lg text-kumo-default transition-colors hover:bg-kumo-tint"
                                data-haptic="light"
                            >
                                <XIcon className="size-5" aria-hidden="true" />
                            </DialogBase.Close>
                            <div
                                data-sidebar="sidebar"
                                data-mobile="true"
                                className={cn(
                                    "flex h-full w-full flex-col bg-kumo-base text-kumo-default",
                                    className,
                                )}
                            >
                                {children}
                            </div>
                        </DialogBase.Popup>
                    </DialogBase.Portal>
                </DialogBase.Root>
            );
        }

        // Resolve the target width from CSS variables or literal values
        const collapsedWidth =
            collapsible === "icon" ? "var(--sidebar-width-icon)" : "0px";
        const expandedWidth = resizable ? `${width}px` : "var(--sidebar-width)";
        const targetWidth =
            state === "expanded" ? expandedWidth : collapsedWidth;

        return (
            <aside
                ref={ref}
                data-state={state}
                data-side={side}
                data-variant={variant}
                data-collapsible={collapsible}
                data-sidebar="sidebar"
                style={{ width: targetWidth }}
                className={cn(
                    "group/sidebar relative flex h-full shrink-0 grow-0 flex-col",
                    // overflow-hidden makes flex min-width resolve to 0 (per spec),
                    // preventing children from pushing the sidebar wider than its width
                    "min-w-0 overflow-hidden whitespace-nowrap",
                    "bg-kumo-base text-kumo-default",
                    // Transition width — matches production SidebarNav curve exactly
                    "transition-[width] duration-250 ease-[cubic-bezier(0.77,0,0.175,1)] will-change-[width]",
                    "motion-reduce:transition-none",
                    // Disable transition during resize drag
                    isResizing && "transition-none!",
                    variant === "sidebar" &&
                        (side === "left"
                            ? "border-r border-kumo-hairline"
                            : "border-l border-kumo-hairline"),
                    variant === "floating" &&
                        "m-2 rounded-lg border border-kumo-hairline shadow-lg",
                    className,
                )}
                {...props}
            >
                {children}
            </aside>
        );
    },
    { displayName: "Sidebar" },
);

// ============================================================================
// Sidebar Header
// ============================================================================

/**
 * Top section of the sidebar. Typically contains a logo, title, and action button.
 *
 * @example
 * ```tsx
 * <Sidebar.Header>
 *   <CloudflareLogo />
 *   <span>Design Engineering</span>
 *   <Button shape="square" icon={CaretUpDownIcon} aria-label="Switch" />
 * </Sidebar.Header>
 * ```
 */
const SidebarHeader = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"div"> & {
        ref?: React.Ref<HTMLDivElement>;
    }) => (
        <div
            ref={ref}
            data-sidebar="header"
            className={cn(
                "flex items-center gap-2 border-b border-kumo-hairline px-2 py-3",
                "overflow-hidden",
                // Collapsed: just remove border, keep same height
                "group-data-[state=collapsed]/sidebar:border-b-0",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.Header" },
);

// ============================================================================
// Sidebar Content
// ============================================================================

/**
 * Scrollable middle section of the sidebar. Contains nav groups and menus.
 *
 * @example
 * ```tsx
 * <Sidebar.Content>
 *   <Sidebar.Group>...</Sidebar.Group>
 * </Sidebar.Content>
 * ```
 */
const SidebarContent = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"div"> & {
        ref?: React.Ref<HTMLDivElement>;
    }) => (
        <div
            ref={ref}
            data-sidebar="content"
            className={cn(
                "flex min-w-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto px-2 py-2",
                // Collapsed: flatten spacing so icons are evenly spaced
                "group-data-[state=collapsed]/sidebar:gap-0 group-data-[state=collapsed]/sidebar:py-0",
                "group-data-[state=collapsed]/sidebar:overflow-x-hidden",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.Content" },
);

// ============================================================================
// Sidebar Footer
// ============================================================================

/**
 * Bottom-pinned section of the sidebar. Typically contains toggle button and help actions.
 *
 * @example
 * ```tsx
 * <Sidebar.Footer>
 *   <Sidebar.Trigger />
 *   <Button shape="square" icon={InfoIcon} aria-label="Help" />
 * </Sidebar.Footer>
 * ```
 */
const SidebarFooter = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"div"> & {
        ref?: React.Ref<HTMLDivElement>;
    }) => (
        <div
            ref={ref}
            data-sidebar="footer"
            className={cn(
                "flex min-w-0 flex-col gap-2 border-t border-kumo-hairline px-2 py-2",
                // Collapsed: remove border, tighten padding
                "group-data-[state=collapsed]/sidebar:border-t-0 group-data-[state=collapsed]/sidebar:py-1",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.Footer" },
);

// ============================================================================
// Sidebar Group
// ============================================================================

/** Context to signal children they're inside a collapsible group and provide open state. */
interface SidebarGroupCollapsibleContextValue {
    isCollapsible: boolean;
    isOpen: boolean;
}
const SidebarGroupCollapsibleContext =
    createContext<SidebarGroupCollapsibleContextValue>({
        isCollapsible: false,
        isOpen: true,
    });

export interface SidebarGroupProps extends ComponentPropsWithoutRef<"div"> {
    /** When true, the group can be expanded/collapsed via its label. @default false */
    collapsible?: boolean;
    /** Initial open state when collapsible and uncontrolled. @default true */
    defaultOpen?: boolean;
    /** Controlled open state (collapsible mode only). */
    open?: boolean;
    /** Callback when open state changes (collapsible mode only). */
    onOpenChange?: (open: boolean) => void;
}

/**
 * Groups related menu items with an optional label.
 * When `collapsible` is set, wraps content with Base UI Collapsible for
 * animated expand/collapse via the group label.
 *
 * @example Non-collapsible group
 * ```tsx
 * <Sidebar.Group>
 *   <Sidebar.GroupLabel>Build</Sidebar.GroupLabel>
 *   <Sidebar.Menu>...</Sidebar.Menu>
 * </Sidebar.Group>
 * ```
 *
 * @example Collapsible group (requires GroupContent for animation)
 * ```tsx
 * <Sidebar.Group collapsible defaultOpen>
 *   <Sidebar.GroupLabel>Build</Sidebar.GroupLabel>
 *   <Sidebar.GroupContent>
 *     <Sidebar.Menu>...</Sidebar.Menu>
 *   </Sidebar.GroupContent>
 * </Sidebar.Group>
 * ```
 */
const SidebarGroup = Object.assign(
    ({
        className,
        collapsible = false,
        defaultOpen = true,
        open: openProp,
        onOpenChange,
        children,
        ref,
        ...props
    }: SidebarGroupProps & { ref?: React.Ref<HTMLDivElement> }) => {
        // Track internal open state for uncontrolled mode
        const [internalOpen, setInternalOpen] = useState(defaultOpen);
        const isOpen = openProp ?? internalOpen;

        const handleOpenChange = useCallback(
            (newOpen: boolean) => {
                setInternalOpen(newOpen);
                onOpenChange?.(newOpen);
            },
            [onOpenChange],
        );

        const contextValue = useMemo(
            () => ({ isCollapsible: collapsible, isOpen }),
            [collapsible, isOpen],
        );

        const content = (
            <div
                ref={ref}
                data-sidebar="group"
                className={cn(
                    "flex min-w-0 flex-col gap-1",
                    // Collapsed: remove internal gap so icons stack uniformly
                    "group-data-[state=collapsed]/sidebar:gap-0",
                    "has-data-[active=true]:[&>button[data-sidebar=group-label]]:text-black!",
                    className,
                )}
                {...props}
            >
                {children}
            </div>
        );

        if (!collapsible) {
            return (
                <SidebarGroupCollapsibleContext.Provider value={contextValue}>
                    {content}
                </SidebarGroupCollapsibleContext.Provider>
            );
        }

        return (
            <SidebarGroupCollapsibleContext.Provider value={contextValue}>
                <CollapsibleBase.Root
                    defaultOpen={defaultOpen}
                    open={openProp}
                    onOpenChange={handleOpenChange}
                    className="min-w-0"
                >
                    {content}
                </CollapsibleBase.Root>
            </SidebarGroupCollapsibleContext.Provider>
        );
    },
    { displayName: "Sidebar.Group" },
);

// ============================================================================
// Sidebar GroupLabel
// ============================================================================

/**
 * Section label for a sidebar group (e.g., "Build", "Protect & Connect").
 * Hidden when the sidebar is collapsed to icon-only mode.
 *
 * When used inside a collapsible `Sidebar.Group`, renders as a
 * `Collapsible.Trigger` with an auto-rotating chevron.
 *
 * @example
 * ```tsx
 * <Sidebar.GroupLabel>Build</Sidebar.GroupLabel>
 * ```
 */
const SidebarGroupLabel = Object.assign(
    function SidebarGroupLabel({
        className,
        children,
        ref,
        icon: IconProp,
        size = "base",
        active = false,
        ...props
    }: ComponentPropsWithoutRef<"div"> & {
        ref?: React.Ref<HTMLDivElement>;
        icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
        size?: SidebarMenuButtonSize;
        active?: boolean;
    }) {
        const { isCollapsible } = use(SidebarGroupCollapsibleContext);

        // Render icon — supports both component types and React elements
        const iconNode = (() => {
            if (!IconProp) return null;
            if (React.isValidElement(IconProp)) return IconProp;
            const Comp = IconProp as React.ComponentType<{
                className?: string;
            }>;

            return (
                <Comp
                    className={cn(
                        "shrink-0",
                        size === "base" ? "size-4" : "size-3.5",
                    )}
                />
            );
        })();

        const content = (
            <>
                {iconNode}
                <span
                    className={cn(
                        "flex min-w-0 flex-1 items-center truncate overflow-hidden text-left",
                        "group-data-[state=collapsed]/sidebar:hidden",
                    )}
                >
                    {children}
                </span>
            </>
        );

        const buttonClasses = SIDEBAR_MENU_BUTTON_CLASSES(size, active);

        if (isCollapsible) {
            return (
                <CollapsibleBase.Trigger
                    ref={ref as React.Ref<HTMLButtonElement>}
                    data-sidebar="group-label"
                    className={cn(
                        buttonClasses,
                        "group/group-label flex w-full cursor-pointer items-center px-3 py-1 text-kumo-subtle",
                        "group-data-[state=collapsed]/sidebar:hidden",
                        className,
                    )}
                    {...(props as ComponentPropsWithoutRef<"button">)}
                >
                    {content}
                    <CaretRightIcon
                        className={cn(
                            "ml-auto size-3 shrink-0 text-kumo-subtle transition-transform duration-200",
                            "group-data-panel-open/group-label:rotate-90",
                        )}
                    />
                </CollapsibleBase.Trigger>
            );
        }

        return (
            <div
                ref={ref}
                data-sidebar="group-label"
                className={cn(
                    buttonClasses,
                    "truncate px-3 py-1 leading-none text-kumo-subtle",
                    "group-data-[state=collapsed]/sidebar:hidden",
                    className,
                )}
                {...props}
            >
                {children}
            </div>
        );
    },
    { displayName: "Sidebar.GroupLabel" },
);

// ============================================================================
// Sidebar GroupContent
// ============================================================================

/**
 * Animation wrapper for collapsible group content. Uses CSS grid-rows
 * for smooth height transitions when the group is expanded/collapsed.
 *
 * **Only needed for collapsible groups.** For non-collapsible groups,
 * place `Menu` directly inside `Group` — no wrapper required.
 *
 * @example Collapsible group (GroupContent required)
 * ```tsx
 * <Sidebar.Group collapsible defaultOpen>
 *   <Sidebar.GroupLabel>Build</Sidebar.GroupLabel>
 *   <Sidebar.GroupContent>
 *     <Sidebar.Menu>...</Sidebar.Menu>
 *   </Sidebar.GroupContent>
 * </Sidebar.Group>
 * ```
 *
 * @example Non-collapsible group (no GroupContent needed)
 * ```tsx
 * <Sidebar.Group>
 *   <Sidebar.GroupLabel>Overview</Sidebar.GroupLabel>
 *   <Sidebar.Menu>...</Sidebar.Menu>
 * </Sidebar.Group>
 * ```
 */
const SidebarGroupContent = Object.assign(
    function SidebarGroupContent({
        className,
        children,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"div"> & {
        ref?: React.Ref<HTMLDivElement>;
    }) {
        const { isCollapsible, isOpen } = use(SidebarGroupCollapsibleContext);

        if (isCollapsible) {
            return (
                <div
                    ref={ref}
                    data-sidebar="group-content"
                    className={cn(
                        "grid",
                        // Animate height via grid-rows — matches production NavGroup pattern
                        "transition-[grid-template-rows] duration-250 ease-[cubic-bezier(0.77,0,0.175,1)]",
                        "motion-reduce:transition-none",
                        // Default: collapsed
                        "grid-rows-[0fr]",
                        // When sidebar is expanded, respect group open/close state
                        isOpen
                            ? "group-data-[state=expanded]/sidebar:grid-rows-[1fr]"
                            : "group-data-[state=expanded]/sidebar:grid-rows-[0fr]",
                        className,
                    )}
                    {...props}
                >
                    <div className="overflow-hidden">{children}</div>
                </div>
            );
        }

        return (
            <div
                ref={ref}
                data-sidebar="group-content"
                className={cn("flex flex-col", className)}
                {...props}
            >
                {children}
            </div>
        );
    },
    { displayName: "Sidebar.GroupContent" },
);

// ============================================================================
// MenuItem / MenuSubItem auto-wrap contexts
// ============================================================================

/**
 * When `true`, indicates the component is already wrapped in a `MenuItem` `<li>`.
 * `MenuButton` checks this: if `false`, it auto-wraps itself in an `<li>`.
 */
const MenuItemContext = createContext(false);

/**
 * When `true`, indicates the component is already wrapped in a `MenuSubItem` `<li>`.
 * `MenuSubButton` checks this: if `false`, it auto-wraps itself in an `<li>`.
 */
const MenuSubItemContext = createContext(false);

// ============================================================================
// Sidebar Menu
// ============================================================================

/**
 * Navigation menu list. Renders as `<ul>`.
 *
 * `MenuButton` auto-wraps in `<li>` so `MenuItem` is optional for simple items.
 *
 * @example Simple usage
 * ```tsx
 * <Sidebar.Menu>
 *   <Sidebar.MenuButton icon={HouseIcon} active>Account home</Sidebar.MenuButton>
 *   <Sidebar.MenuButton icon={GlobeIcon}>Domains</Sidebar.MenuButton>
 * </Sidebar.Menu>
 * ```
 *
 * @example With explicit MenuItem (needed for MenuAction sibling)
 * ```tsx
 * <Sidebar.Menu>
 *   <Sidebar.MenuItem>
 *     <Sidebar.MenuButton icon={GearIcon}>Settings</Sidebar.MenuButton>
 *     <Sidebar.MenuAction><PencilIcon /></Sidebar.MenuAction>
 *   </Sidebar.MenuItem>
 * </Sidebar.Menu>
 * ```
 */
const SidebarMenu = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"ul"> & {
        ref?: React.Ref<HTMLUListElement>;
    }) => (
        <ul
            ref={ref}
            data-sidebar="menu"
            className={cn(
                "m-0 flex min-w-0 list-none flex-col gap-0.5 p-0",
                "group-data-[state=collapsed]/sidebar:gap-0",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.Menu" },
);

// ============================================================================
// Sidebar MenuItem
// ============================================================================

/**
 * Individual menu list item. Renders as `<li>`.
 *
 * **Optional when using `MenuButton` directly** — `MenuButton` auto-wraps
 * itself in a `<li>` when not already inside a `MenuItem`. Use `MenuItem`
 * explicitly when you need to place siblings (e.g., `MenuAction`) alongside
 * a `MenuButton`.
 *
 * @example Explicit usage (needed for MenuAction sibling)
 * ```tsx
 * <Sidebar.MenuItem>
 *   <Sidebar.MenuButton icon={GearIcon}>Settings</Sidebar.MenuButton>
 *   <Sidebar.MenuAction><PencilIcon /></Sidebar.MenuAction>
 * </Sidebar.MenuItem>
 * ```
 */
const SidebarMenuItem = Object.assign(
    ({
        className,
        children,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"li"> & { ref?: React.Ref<HTMLLIElement> }) => (
        <MenuItemContext.Provider value={true}>
            <li
                ref={ref}
                data-sidebar="menu-item"
                className={cn("relative", className)}
                {...props}
            >
                {children}
            </li>
        </MenuItemContext.Provider>
    ),
    { displayName: "Sidebar.MenuItem" },
);

// ============================================================================
// Sidebar MenuButton
// ============================================================================

export type SidebarMenuButtonSize = "base" | "sm";

/** Match native attributes and handlers to whichever element is rendered. */
type SidebarMenuElementProps =
    | (Omit<ComponentPropsWithoutRef<"button">, "className" | "children"> & {
          href?: undefined;
          ref?: React.Ref<HTMLButtonElement>;
      })
    | (Omit<
          ComponentPropsWithoutRef<"a">,
          "className" | "children" | "href"
      > & {
          href: string;
          ref?: React.Ref<HTMLAnchorElement>;
      });

export type SidebarMenuButtonProps = SidebarMenuElementProps & {
    icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
    active?: boolean;
    /**
     * Button size.
     * - `"base"` — Standard nav item
     * - `"sm"` — Compact nav item
     * @default "base"
     */
    size?: SidebarMenuButtonSize;
    tooltip?: string;
    className?: string;
    children?: ReactNode;
};

/**
 * Primary interactive element inside a menu item. Renders as a `<button>` or link.
 * Supports icons, active state, and auto-tooltip when the sidebar is collapsed.
 *
 * **Auto-wraps in `<li>`** when not already inside a `Sidebar.MenuItem`.
 * Use `MenuItem` explicitly only when you need siblings (e.g., `MenuAction`).
 *
 * When used as a `Collapsible.Trigger` via `render` prop, the expand/collapse chevron
 * auto-rotates thanks to Base UI's `data-panel-open` attribute combined with
 * `group/menu-button` CSS grouping.
 *
 * @example Simple usage (auto-wrapped in `<li>`)
 * ```tsx
 * <Sidebar.Menu>
 *   <Sidebar.MenuButton icon={GlobeIcon} active>Domains</Sidebar.MenuButton>
 *   <Sidebar.MenuButton icon={ClockIcon} href="/recents">Recents</Sidebar.MenuButton>
 * </Sidebar.Menu>
 * ```
 *
 * @example With MenuAction sibling (explicit MenuItem needed)
 * ```tsx
 * <Sidebar.MenuItem>
 *   <Sidebar.MenuButton icon={GearIcon}>Settings</Sidebar.MenuButton>
 *   <Sidebar.MenuAction><PencilIcon /></Sidebar.MenuAction>
 * </Sidebar.MenuItem>
 * ```
 */
const SidebarMenuButton = Object.assign(
    function SidebarMenuButton({
        className,
        icon: IconProp,
        active = false,
        size = "base",
        tooltip,
        children,
        iconClassName,
        ...element
    }: SidebarMenuButtonProps & {
        iconClassName?: string;
    }) {
        const { state } = useSidebar();
        const LinkComponent = useLinkComponent();
        const isInsideMenuItem = use(MenuItemContext);

        // Render icon — supports both component types and React elements
        const iconNode = (() => {
            if (!IconProp) return null;
            if (React.isValidElement(IconProp)) return IconProp;
            const Comp = IconProp as React.ComponentType<{
                className?: string;
            }>;

            return (
                <Comp
                    className={cn(
                        "shrink-0 text-[#898989]",
                        iconClassName,
                        size === "base" ? "size-4" : "size-3.5",
                    )}
                />
            );
        })();

        const content = (
            <>
                {iconNode}
                <span
                    className={cn(
                        "flex min-w-0 flex-1 items-center overflow-hidden text-left",
                        "group-data-[state=collapsed]/sidebar:hidden",
                    )}
                >
                    {children}
                </span>
            </>
        );

        let button: React.ReactNode;

        const buttonClasses = SIDEBAR_MENU_BUTTON_CLASSES(
            size,
            active,
            cn(
                element.href !== undefined && "leading-none no-underline",
                className,
            ),
        );

        if (element.href !== undefined) {
            const { ref, href, ...props } = element;
            button = (
                <LinkComponent
                    {...props}
                    ref={ref}
                    className={buttonClasses}
                    href={href}
                    to={href}
                    data-active={active || undefined}
                    data-sidebar="menu-button"
                    data-size={size}
                >
                    {content}
                </LinkComponent>
            );
        } else {
            const { ref, href: _href, ...props } = element;
            button = (
                <button
                    ref={ref}
                    type="button"
                    className={buttonClasses}
                    data-active={active || undefined}
                    data-sidebar="menu-button"
                    data-size={size}
                    {...props}
                >
                    {content}
                </button>
            );
        }

        // Wrap in Tooltip when collapsed and tooltip text is provided.
        // Use render prop so Tooltip merges onto the button/link
        // instead of wrapping it in another <button> (which would cause invalid nesting).
        if (state === "collapsed" && tooltip) {
            button = (
                <Tooltip>
                    <TooltipTrigger render={button} />
                    <TooltipContent side="right">{tooltip}</TooltipContent>
                </Tooltip>
            );
        }

        // Auto-wrap in <li> when not already inside a MenuItem
        if (!isInsideMenuItem) {
            return (
                <li data-sidebar="menu-item" className="relative">
                    {button}
                </li>
            );
        }

        return button;
    },
    { displayName: "Sidebar.MenuButton" },
);

// ============================================================================
// Sidebar MenuAction
// ============================================================================

/**
 * Right-aligned action button inside a menu item (e.g., settings gear, plus icon).
 * Positioned absolutely so it overlays the menu button.
 * Hidden when the sidebar is collapsed.
 */
const SidebarMenuAction = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"button"> & {
        ref?: React.Ref<HTMLButtonElement>;
    }) => (
        <button
            ref={ref}
            type="button"
            data-sidebar="menu-action"
            className={cn(
                "absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center justify-center rounded-xl p-1",
                "text-kumo-subtle hover:bg-kumo-overlay",
                "focus-visible:ring-2 focus-visible:ring-kumo-brand",
                "transition-colors duration-150",
                "group-data-[state=collapsed]/sidebar:hidden",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.MenuAction" },
);

// ============================================================================
// Sidebar MenuBadge
// ============================================================================

/**
 * Badge pill displayed inside a menu button (e.g., "Beta", "New").
 * Uses dashed border styling matching the Cloudflare design system.
 *
 * @example
 * ```tsx
 * <Sidebar.MenuSubButton>
 *   Containers
 *   <Sidebar.MenuBadge>Beta</Sidebar.MenuBadge>
 * </Sidebar.MenuSubButton>
 * ```
 */
const SidebarMenuBadge = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"span"> & {
        ref?: React.Ref<HTMLSpanElement>;
    }) => (
        <span
            ref={ref}
            data-sidebar="menu-badge"
            className={cn(
                "inline-flex shrink-0 items-center rounded-full border border-dashed border-kumo-hairline",
                "px-1.5 py-0.5 text-kumo-subtle select-none",
                // Hidden when collapsed
                "group-data-[state=collapsed]/sidebar:hidden",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.MenuBadge" },
);

// ============================================================================
// Sidebar MenuSub
// ============================================================================

/**
 * Indented sub-menu container for child navigation items. Renders as `<ul>` with
 * a left border accent for visual hierarchy.
 *
 * `MenuSubButton` auto-wraps in `<li>` so `MenuSubItem` is optional.
 *
 * @example
 * ```tsx
 * <Sidebar.MenuSub>
 *   <Sidebar.MenuSubButton active>Workers & Pages</Sidebar.MenuSubButton>
 *   <Sidebar.MenuSubButton>Durable Objects</Sidebar.MenuSubButton>
 * </Sidebar.MenuSub>
 * ```
 */
const SidebarMenuSub = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"ul"> & {
        ref?: React.Ref<HTMLUListElement>;
    }) => (
        <ul
            ref={ref}
            data-sidebar="menu-sub"
            className={cn(
                "m-0 ml-4.5 flex min-w-0 list-none flex-col gap-0.5 border-l border-gray-300 p-0 pl-2.5",
                // Hidden when collapsed
                "group-data-[state=collapsed]/sidebar:hidden",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.MenuSub" },
);

// ============================================================================
// Sidebar MenuSubItem
// ============================================================================

/**
 * Individual item inside a sub-menu. Renders as `<li>`.
 *
 * **Optional when using `MenuSubButton` directly** — `MenuSubButton` auto-wraps
 * itself in a `<li>` when not already inside a `MenuSubItem`.
 */
const SidebarMenuSubItem = Object.assign(
    ({
        className,
        children,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"li"> & { ref?: React.Ref<HTMLLIElement> }) => (
        <MenuSubItemContext.Provider value={true}>
            <li
                ref={ref}
                data-sidebar="menu-sub-item"
                className={cn("relative", className)}
                {...props}
            >
                {children}
            </li>
        </MenuSubItemContext.Provider>
    ),
    { displayName: "Sidebar.MenuSubItem" },
);

// ============================================================================
// Sidebar MenuSubButton
// ============================================================================

export type SidebarMenuSubButtonProps = SidebarMenuElementProps & {
    /** Marks this sub-item as currently active/selected. @default false */
    active?: boolean;
    className?: string;
    children?: ReactNode;
};

/**
 * Button inside a sub-menu item. Does not render an icon (sub-items are
 * indented instead). Supports active state and link rendering.
 *
 * **Auto-wraps in `<li>`** when not already inside a `Sidebar.MenuSubItem`.
 *
 * @example Simple usage (auto-wrapped in `<li>`)
 * ```tsx
 * <Sidebar.MenuSub>
 *   <Sidebar.MenuSubButton active>Workers & Pages</Sidebar.MenuSubButton>
 *   <Sidebar.MenuSubButton href="/observability">Observability</Sidebar.MenuSubButton>
 * </Sidebar.MenuSub>
 * ```
 */
const SidebarMenuSubButton = Object.assign(
    function SidebarMenuSubButton({
        className,
        active = false,
        children,
        ...element
    }: SidebarMenuSubButtonProps) {
        const LinkComponent = useLinkComponent();
        const isInsideMenuSubItem = use(MenuSubItemContext);

        // const buttonClasses = cn(
        //     "flex min-h-[34px] w-full min-w-0 items-center gap-2 rounded-lg px-3 py-1 font-medium text-[14px]/none",
        //     "text-kumo-default transition-colors duration-150",
        //     !active && "hover:bg-kumo-tint",
        //     active && "bg-kumo-tint",
        //     "focus-visible:ring-2 focus-visible:ring-kumo-brand",
        //     className,
        // );

        const buttonClasses = SIDEBAR_MENU_BUTTON_CLASSES(
            "base",
            active,
            cn(
                element.href !== undefined && "leading-none no-underline",
                className,
            ),
        );

        const content = (
            <span className="flex-1 truncate text-left">{children}</span>
        );

        let button: React.ReactNode;

        if (element.href !== undefined) {
            const { href, ref, ...props } = element;
            button = (
                <LinkComponent
                    {...props}
                    ref={ref}
                    className={buttonClasses}
                    href={href}
                    to={href}
                    data-active={active || undefined}
                    data-sidebar="menu-sub-button"
                >
                    {content}
                </LinkComponent>
            );
        } else {
            const { ref, href: _href, ...props } = element;
            button = (
                <button
                    ref={ref}
                    type="button"
                    className={buttonClasses}
                    data-active={active || undefined}
                    data-sidebar="menu-sub-button"
                    {...props}
                >
                    {content}
                </button>
            );
        }

        // Auto-wrap in <li> when not already inside a MenuSubItem
        if (!isInsideMenuSubItem) {
            return (
                <li data-sidebar="menu-sub-item" className="relative">
                    {button}
                </li>
            );
        }

        return button;
    },
    { displayName: "Sidebar.MenuSubButton" },
);

// ============================================================================
// Sidebar Separator
// ============================================================================

/**
 * Horizontal divider line between sidebar sections.
 */
const SidebarSeparator = Object.assign(
    ({
        className,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"hr"> & { ref?: React.Ref<HTMLHRElement> }) => (
        <hr
            ref={ref}
            data-sidebar="separator"
            className={cn(
                "mx-2 h-px min-h-px border-0 bg-kumo-hairline",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.Separator" },
);

// ============================================================================
// Sidebar Input
// ============================================================================

export interface SidebarInputProps extends ComponentPropsWithoutRef<"button"> {
    /** Placeholder text displayed inside the search trigger. @default "Search..." */
    placeholder?: string;
    /** Keyboard shortcut hint (e.g., "⌘K"). */
    shortcut?: string;
}

/**
 * Search trigger button styled as an input. Typically opens a command palette.
 *
 * @example
 * ```tsx
 * <Sidebar.Input placeholder="Quick search..." shortcut="⌘K" onClick={openSearch} />
 * ```
 */
const SidebarInput = Object.assign(
    ({
        className,
        placeholder = "Search...",
        shortcut,
        children,
        ref,
        ...props
    }: SidebarInputProps & { ref?: React.Ref<HTMLButtonElement> }) => (
        <button
            ref={ref}
            type="button"
            data-sidebar="input"
            className={cn(
                "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm",
                "bg-kumo-base text-kumo-subtle ring ring-kumo-hairline",
                "transition-[color,background-color,padding,box-shadow] duration-250 ease-[cubic-bezier(0.77,0,0.175,1)]",
                "hover:bg-kumo-overlay",
                "focus-visible:ring-2 focus-visible:ring-kumo-brand",
                // Collapsed: icon-only, padding centers icon, ring fades via box-shadow transition
                "group-data-[state=collapsed]/sidebar:px-2 group-data-[state=collapsed]/sidebar:ring-0",
                className,
            )}
            {...props}
        >
            <MagnifyingGlassIcon className="size-4 shrink-0 text-kumo-subtle" />
            <span className="flex-1 truncate text-left group-data-[state=collapsed]/sidebar:hidden">
                {children ?? placeholder}
            </span>
            {shortcut && (
                <kbd className="ml-auto font-sans text-xs text-kumo-subtle group-data-[state=collapsed]/sidebar:hidden">
                    {shortcut}
                </kbd>
            )}
        </button>
    ),
    { displayName: "Sidebar.Input" },
);

// ============================================================================
// Sidebar Trigger
// ============================================================================

/**
 * Button that toggles the sidebar open/collapsed. Uses `toggleSidebar()` from context.
 * Defaults to a `SidebarSimpleIcon`, left-aligned.
 *
 * @example
 * ```tsx
 * <Sidebar.Trigger />
 * <Sidebar.Trigger><PanelLeftIcon className="size-5" /></Sidebar.Trigger>
 * ```
 */
const SidebarTrigger = Object.assign(
    ({
        className,
        children,
        onClick,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"button"> & {
        ref?: React.Ref<HTMLButtonElement>;
    }) => {
        const { toggleSidebar } = useSidebar();

        return (
            <button
                ref={ref}
                type="button"
                data-sidebar="trigger"
                aria-label="Toggle sidebar"
                className={cn(
                    "flex items-center rounded-xl p-1.5",
                    "text-kumo-subtle hover:bg-kumo-overlay hover:text-kumo-default",
                    "focus-visible:ring-2 focus-visible:ring-kumo-brand",
                    "transition-colors duration-150",
                    className,
                )}
                onClick={(e) => {
                    onClick?.(e);
                    toggleSidebar();
                }}
                {...props}
            >
                {children ?? <SidebarSimpleIcon className="size-5" />}
            </button>
        );
    },
    { displayName: "Sidebar.Trigger" },
);

// ============================================================================
// Sidebar Rail
// ============================================================================

/**
 * Invisible interaction strip at the sidebar edge for click-to-toggle.
 * Renders a thin hover-sensitive area between the sidebar and main content.
 */
const SidebarRail = Object.assign(
    ({
        className,
        onClick,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"button"> & {
        ref?: React.Ref<HTMLButtonElement>;
    }) => {
        const { toggleSidebar } = useSidebar();

        return (
            <button
                ref={ref}
                type="button"
                data-sidebar="rail"
                aria-label="Toggle sidebar"
                tabIndex={-1}
                className={cn(
                    "absolute inset-y-0 z-20 hidden w-4 -translate-x-1/2 cursor-pointer transition-all",
                    "after:absolute after:inset-y-0 after:left-1/2 after:w-0.5",
                    "hover:after:bg-kumo-brand/20",
                    "group-data-[side=left]/sidebar-wrapper:right-0",
                    "group-data-[side=right]/sidebar-wrapper:left-0",
                    "sm:flex",
                    className,
                )}
                {...props}
                onClick={(event) => {
                    onClick?.(event);
                    if (!event.defaultPrevented) toggleSidebar();
                }}
            />
        );
    },
    { displayName: "Sidebar.Rail" },
);

// ============================================================================
// Sidebar ResizeHandle
// ============================================================================

/**
 * Drag handle for resizing the sidebar. Renders when `resizable` is true in
 * both expanded and collapsed states.
 *
 * - **Expanded → drag inward past `minWidth`**: auto-collapses to icon-only.
 * - **Collapsed → drag outward past `minWidth`**: auto-expands and begins
 *   tracking width from `minWidth`.
 */
const SidebarResizeHandle = Object.assign(
    ({
        className,
        onPointerDown,
        ref,
        ...props
    }: ComponentPropsWithoutRef<"div"> & {
        ref?: React.Ref<HTMLDivElement>;
    }) => {
        const {
            side,
            resizable,
            setIsResizing,
            setWidth,
            setOpen,
            open,
            minWidth,
        } = useSidebar();
        const stopDrag = useRef<(() => void) | null>(null);
        useEffect(() => () => stopDrag.current?.(), [resizable]);

        if (!resizable) return null;

        const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
            onPointerDown?.(e);
            if (e.defaultPrevented || e.button !== 0 || stopDrag.current)
                return;
            e.preventDefault();
            setIsResizing(true);
            const { clientX: startX, currentTarget: target, pointerId } = e;
            let wasCollapsed = !open;

            const wrapper = target.closest("[data-sidebar-wrapper]");
            const sidebar = wrapper?.querySelector("[data-sidebar='sidebar']");
            const startWidth = sidebar?.getBoundingClientRect().width ?? 0;

            // Cancellation, window blur and unmount all release the same drag listeners.
            const cleanup = () => {
                stopDrag.current = null;
                setIsResizing(false);
                document.removeEventListener("pointermove", handlePointerMove);
                document.removeEventListener("pointerup", finishPointer);
                document.removeEventListener("pointercancel", finishPointer);
                target.removeEventListener("lostpointercapture", finishPointer);
                window.removeEventListener("blur", cleanup);
            };

            const handlePointerMove = (moveEvent: PointerEvent) => {
                if (moveEvent.pointerId !== pointerId) return;
                const delta =
                    side === "left"
                        ? moveEvent.clientX - startX
                        : startX - moveEvent.clientX;
                const rawWidth = startWidth + delta;

                if (wasCollapsed) {
                    // Dragging outward from collapsed — expand once past minWidth
                    if (rawWidth >= minWidth) {
                        wasCollapsed = false;
                        setOpen(true);
                        setWidth(rawWidth);
                    }

                    return;
                }

                // Dragging inward while expanded — collapse when below minWidth
                if (rawWidth < minWidth) {
                    setOpen(false);
                    wasCollapsed = true;

                    return;
                }

                setWidth(rawWidth);
            };

            const finishPointer = (event: PointerEvent) => {
                if (event.pointerId === pointerId) cleanup();
            };

            stopDrag.current = cleanup;
            document.addEventListener("pointermove", handlePointerMove);
            document.addEventListener("pointerup", finishPointer);
            document.addEventListener("pointercancel", finishPointer);
            target.addEventListener("lostpointercapture", finishPointer);
            window.addEventListener("blur", cleanup);
        };

        return (
            <div
                ref={ref}
                data-sidebar="resize-handle"
                className={cn(
                    "absolute inset-y-0 z-20 hidden w-1 cursor-col-resize transition-colors sm:block",
                    "hover:bg-kumo-brand/30 active:bg-kumo-brand/50",
                    side === "left" && "right-0",
                    side === "right" && "left-0",
                    className,
                )}
                {...props}
                onPointerDown={handlePointerDown}
            />
        );
    },
    { displayName: "Sidebar.ResizeHandle" },
);

// ============================================================================
// Sidebar MenuChevron
// ============================================================================

/**
 * Auto-rotating chevron for collapsible menu items. When the parent
 * `MenuButton` is used as a `Collapsible.Trigger`, Base UI sets
 * `data-panel-open` on the trigger — the chevron rotates automatically via CSS.
 *
 * @example
 * ```tsx
 * <Sidebar.CollapsibleTrigger render={<Sidebar.MenuButton icon={ComputeIcon} />}>
 *   Compute
 *   <Sidebar.MenuChevron />
 * </Sidebar.CollapsibleTrigger>
 * ```
 */
function SidebarMenuChevron({ className }: { className?: string }) {
    return (
        <CaretRightIcon
            className={cn(
                "ml-auto size-4 shrink-0 text-kumo-subtle transition-transform duration-200",
                // Auto-rotate when inside an open Collapsible trigger
                "group-data-panel-open/menu-button:rotate-90",
                // Hidden when collapsed
                "group-data-[state=collapsed]/sidebar:hidden",
                className,
            )}
        />
    );
}

SidebarMenuChevron.displayName = "Sidebar.MenuChevron";

// ============================================================================
// Collapsible re-exports
// ============================================================================

/**
 * Base UI Collapsible.Root for sidebar sub-menu expand/collapse.
 * @see https://base-ui.com/react/components/collapsible
 */
const SidebarCollapsible = CollapsibleBase.Root;

/**
 * Base UI Collapsible.Trigger for sidebar sub-menu toggle.
 * Use `render` prop to compose with `Sidebar.MenuButton`.
 *
 * @example
 * ```tsx
 * <Sidebar.CollapsibleTrigger render={<Sidebar.MenuButton icon={DiamondIcon} />}>
 *   Compute
 *   <Sidebar.MenuChevron />
 * </Sidebar.CollapsibleTrigger>
 * ```
 */
const SidebarCollapsibleTrigger = CollapsibleBase.Trigger;

/**
 * Animated collapsible panel for sidebar sub-menu content.
 * Wraps Base UI `Collapsible.Panel` with a height transition driven by the
 * `--collapsible-panel-height` CSS variable that Base UI measures automatically.
 *
 * Uses `keepMounted` by default so the exit animation plays before removal.
 *
 * Animation flow:
 * - **Opening**: `data-starting-style` (h=0) → `data-open` (h=measured) — transition up
 * - **Closing**: `data-open` removed, measured height retained until `data-ending-style` (h=0) — transition down
 * - **Closed**: `data-closed` while hidden/mounted; no extra height override needed
 */
const SidebarCollapsibleContent = Object.assign(
    ({
        className,
        keepMounted = true,
        ref,
        ...props
    }: ComponentPropsWithoutRef<typeof CollapsibleBase.Panel> & {
        ref?: React.Ref<HTMLDivElement>;
    }) => (
        <CollapsibleBase.Panel
            ref={ref}
            keepMounted={keepMounted}
            className={cn(
                "overflow-hidden",
                // Default: keep the measured height that Base UI writes to --collapsible-panel-height.
                // This must also remain true during the initial close frame so the exit transition has
                // a real starting height before data-ending-style flips it to 0.
                "h-(--collapsible-panel-height)",
                // Transition height — matches production NavGroup easing
                "transition-[height] duration-250 ease-[cubic-bezier(0.77,0,0.175,1)]",
                "motion-reduce:transition-none",
                // Only force height 0 during the active enter/exit transition phases.
                // Applying h-0 for data-closed snaps the panel shut before Base UI adds
                // data-ending-style, skipping the collapse animation.
                "data-ending-style:h-0 data-starting-style:h-0",
                className,
            )}
            {...props}
        />
    ),
    { displayName: "Sidebar.CollapsibleContent" },
);

// ============================================================================
// Compound Component Export
// ============================================================================

/**
 * Sidebar — responsive navigation panel with expand/collapse support.
 *
 * Compound component: `Sidebar` (root `<aside>`), `.Provider`, `.Header`,
 * `.Content`, `.Footer`, `.Group`, `.GroupLabel`, `.GroupContent`,
 * `.Menu`, `.MenuItem`, `.MenuButton`, `.MenuAction`, `.MenuBadge`,
 * `.MenuSub`, `.MenuSubItem`, `.MenuSubButton`, `.Separator`,
 * `.Input`, `.Trigger`, `.Rail`, `.MenuChevron`,
 * `.Collapsible`, `.CollapsibleTrigger`, `.CollapsibleContent`.
 *
 * Built on `@base-ui/react/collapsible` + `@base-ui/react/dialog`.
 *
 * @example
 * ```tsx
 * <Sidebar.Provider defaultOpen>
 *   <Sidebar>
 *     <Sidebar.Content>
 *       <Sidebar.Group>
 *         <Sidebar.GroupLabel>Overview</Sidebar.GroupLabel>
 *         <Sidebar.Menu>
 *           <Sidebar.MenuButton icon={HouseIcon} active>Home</Sidebar.MenuButton>
 *           <Sidebar.MenuButton icon={GlobeIcon}>Domains</Sidebar.MenuButton>
 *         </Sidebar.Menu>
 *       </Sidebar.Group>
 *     </Sidebar.Content>
 *     <Sidebar.Footer>
 *       <Sidebar.Trigger />
 *     </Sidebar.Footer>
 *   </Sidebar>
 * </Sidebar.Provider>
 * ```
 */
const Sidebar = Object.assign(SidebarRoot, {
    Provider: SidebarProvider,
    Header: SidebarHeader,
    Content: SidebarContent,
    Footer: SidebarFooter,
    Group: SidebarGroup,
    GroupLabel: SidebarGroupLabel,
    GroupContent: SidebarGroupContent,
    Menu: SidebarMenu,
    MenuItem: SidebarMenuItem,
    MenuButton: SidebarMenuButton,
    MenuAction: SidebarMenuAction,
    MenuBadge: SidebarMenuBadge,
    MenuSub: SidebarMenuSub,
    MenuSubItem: SidebarMenuSubItem,
    MenuSubButton: SidebarMenuSubButton,
    Separator: SidebarSeparator,
    Input: SidebarInput,
    Trigger: SidebarTrigger,
    Rail: SidebarRail,
    ResizeHandle: SidebarResizeHandle,
    MenuChevron: SidebarMenuChevron,
    Collapsible: SidebarCollapsible,
    CollapsibleTrigger: SidebarCollapsibleTrigger,
    CollapsibleContent: SidebarCollapsibleContent,
});

export {
    KUMO_SIDEBAR_DEFAULT_VARIANTS,
    KUMO_SIDEBAR_STYLING,
    KUMO_SIDEBAR_VARIANTS,
    type SidebarCollapsible as SidebarCollapsibleType,
    type SidebarSide,
    type SidebarVariant,
} from "./sidebar.variants.ts";
export {
    Sidebar,
    SidebarCollapsible,
    SidebarCollapsibleContent,
    SidebarCollapsibleTrigger,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarInput,
    SidebarMenu,
    SidebarMenuAction,
    SidebarMenuBadge,
    SidebarMenuButton,
    SidebarMenuChevron,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    SidebarProvider,
    SidebarRail,
    SidebarResizeHandle,
    SidebarRoot,
    SidebarSeparator,
    SidebarTrigger,
};
