import type { TabsTab } from "@base-ui/react/tabs";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import {
    type MouseEvent,
    type PointerEvent,
    type ReactNode,
    useEffect,
    useRef,
    useState,
} from "react";

import { cn } from "../../utils/cn";

type KumoTabsVariant = "segmented" | "underline";
type KumoTabsSize = "base" | "sm";

const KUMO_TABS_DEFAULT_VARIANTS = {
    variant: "segmented",
    size: "base",
} satisfies {
    variant: KumoTabsVariant;
    size: KumoTabsSize;
};

export interface KumoTabsVariantsProps {
    /**
     * Tab style.
     * - `"segmented"` — Pill-shaped indicator on a filled track
     * - `"underline"` — Underline indicator below tab text
     * @default "segmented"
     */
    variant?: KumoTabsVariant;
    /**
     * Tab size.
     * - `"base"` — Default size (h-9, text-base)
     * - `"sm"` — Compact size (h-6.5, text-xs) — matches Input size="sm"
     * @default "base"
     */
    size?: KumoTabsSize;
}

/** Configuration for a single tab within the Tabs component. */
export interface TabsItem {
    /** Unique identifier for the tab, used as the controlled value. */
    value: string;
    /** Display content for the tab trigger. */
    label: ReactNode;
    /** Additional CSS classes for this tab trigger. */
    className?: string;
    /**
     * Custom render function or element to replace the tab element (e.g. for link-based tabs).
     * When using a function, it receives the props to spread on the element and the tab's state.
     */
    render?: TabsTab.Props["render"];
}

/**
 * Tabs component props.
 *
 * @example
 * ```tsx
 * <Tabs
 *   tabs={[
 *     { value: "overview", label: "Overview" },
 *     { value: "settings", label: "Settings" },
 *   ]}
 *   value={activeTab}
 *   onValueChange={setActiveTab}
 * />
 * ```
 */
export type TabsProps = KumoTabsVariantsProps & {
    /** Array of tab items to render. */
    tabs?: TabsItem[];
    /** Controlled value. When set, component becomes controlled. */
    value?: string;
    /** Default selected value for uncontrolled mode. Ignored when `value` is set. */
    selectedValue?: string;
    /** Callback fired when the active tab changes. */
    onValueChange?: (value: string) => void;
    /**
     * When `true`, tabs are activated immediately upon receiving focus via arrow keys.
     * When `false` (default), tabs receive focus but require Enter/Space to activate.
     */
    activateOnFocus?: boolean;
    /** Additional CSS classes for the root element. */
    className?: string;
    /** Additional CSS classes for the tab list element. */
    listClassName?: string;
    /** Additional CSS classes for the indicator element. */
    indicatorClassName?: string;
};

/**
 * Tab navigation component with segmented or underline style.
 * Built on Base UI Tabs with animated active indicator.
 *
 * @example
 * ```tsx
 * <Tabs
 *   variant="segmented"
 *   tabs={[{ value: "tab1", label: "Tab 1" }, { value: "tab2", label: "Tab 2" }]}
 *   value={active}
 *   onValueChange={setActive}
 * />
 * ```
 */
export function Tabs({
    tabs,
    value,
    selectedValue,
    onValueChange,
    activateOnFocus,
    className,
    listClassName,
    indicatorClassName,
    variant = KUMO_TABS_DEFAULT_VARIANTS.variant,
    size = KUMO_TABS_DEFAULT_VARIANTS.size,
}: TabsProps) {
    const items: TabsItem[] = tabs ?? [];
    const isSegmented = variant === "segmented";
    const isUnderline = variant === "underline";
    const isSm = size === "sm";
    const { ref: listRef, isOverflowing } = useOverflowDetect(isSegmented);
    const bindDrag = useHorizontalDragScroll(listRef, isOverflowing);

    if (items.length === 0) {
        return null;
    }

    const fallbackValue = items[0]?.value;
    const isControlled = value !== undefined;
    const rootProps = {
        value: isControlled ? value : undefined,
        defaultValue: isControlled
            ? undefined
            : (selectedValue ?? fallbackValue),
    };

    return (
        <TabsPrimitive.Root
            {...rootProps}
            className={cn("relative isolate min-w-0 font-medium", className)}
            onValueChange={(nextValue) => {
                const stringValue = String(nextValue);
                onValueChange?.(stringValue);
            }}
        >
            {/* Background element for segmented variant */}
            {isSegmented && (
                <div
                    className={cn(
                        "bg-kumo-recessed absolute inset-x-0 top-1/2 z-0 -translate-y-1/2 rounded-lg",
                        isSm ? "h-6.5" : "h-9",
                    )}
                />
            )}
            <TabsPrimitive.List
                ref={listRef}
                activateOnFocus={activateOnFocus}
                data-overflowing={isOverflowing ? "" : undefined}
                {...bindDrag()}
                className={tabListClassName(
                    variant,
                    size,
                    isOverflowing,
                    listClassName,
                )}
            >
                {items.map((tab) => (
                    <TabTrigger
                        key={tab.value}
                        tab={tab}
                        variant={variant}
                        size={size}
                        isOverflowing={isOverflowing}
                    />
                ))}
                <TabsPrimitive.Indicator
                    render={({ ref, ...props }) => {
                        const setIndicatorRef = (
                            node: HTMLDivElement | null,
                        ) => {
                            if (typeof ref === "function") {
                                void (
                                    ref as (
                                        instance: HTMLDivElement | null,
                                    ) => void
                                )(node);

                                return;
                            }

                            if (ref && "current" in ref) {
                                (
                                    ref as { current: HTMLDivElement | null }
                                ).current = node;
                            }
                        };

                        return (
                            <div
                                {...props}
                                ref={setIndicatorRef}
                                className={cn(
                                    "absolute left-0 z-1",
                                    "w-(--active-tab-width) translate-x-(--active-tab-left) transition-all duration-200",
                                    "data-[rendered=false]:scale-90 data-[rendered=false]:opacity-0",
                                    isSegmented &&
                                        cn(
                                            "bg-kumo-base ring-kumo-line top-(--active-tab-top) h-(--active-tab-height) shadow-sm ring",
                                            isSm ? "rounded" : "rounded-md",
                                        ),
                                    isUnderline &&
                                        "bg-kumo-brand bottom-0 h-0.5",
                                    indicatorClassName,
                                )}
                            />
                        );
                    }}
                />
            </TabsPrimitive.List>
        </TabsPrimitive.Root>
    );
}

function tabListClassName(
    variant: KumoTabsVariant,
    size: KumoTabsSize,
    isOverflowing: boolean,
    className?: string,
) {
    const isSegmented = variant === "segmented";
    const isUnderline = variant === "underline";
    const isSm = size === "sm";

    return cn(
        "relative flex min-w-0 shrink items-stretch",
        isSegmented &&
            "kumo-tabs-list bg-kumo-recessed ring-kumo-hairline/70 overflow-x-auto rounded-lg px-0.5 ring [--scroll-fade-width:3rem]",
        isSegmented && (isSm ? "h-6.5 rounded-md" : "h-9"),
        isOverflowing && "cursor-grab active:cursor-grabbing",
        isUnderline && "border-kumo-hairline gap-4 border-b pb-2",
        isUnderline && (isSm ? "h-6.5" : "h-7.5"),
        className,
    );
}

/** Keep tab-trigger presentation separate from selection and overflow ownership. */
function TabTrigger({
    tab,
    variant,
    size,
    isOverflowing,
}: {
    tab: TabsItem;
    variant: KumoTabsVariant;
    size: KumoTabsSize;
    isOverflowing: boolean;
}) {
    const isSegmented = variant === "segmented";
    const isUnderline = variant === "underline";
    const isSm = size === "sm";

    return (
        <TabsPrimitive.Tab
            value={tab.value}
            render={tab.render}
            className={cn(
                "focus:ring-kumo-focus/50 focus-visible:ring-kumo-brand relative z-2 flex items-center rounded bg-transparent whitespace-nowrap focus:outline-none focus-visible:ring-2",
                isOverflowing
                    ? "cursor-grab active:cursor-grabbing"
                    : "cursor-pointer",
                isSm ? "text-xs" : "text-base",
                isSegmented &&
                    "text-kumo-subtle hover:text-kumo-default aria-selected:text-kumo-default my-0.5 rounded-md focus-visible:ring-inset",
                isSegmented && (isSm ? "px-2" : "px-2.5"),
                isUnderline &&
                    "text-kumo-subtle hover:bg-kumo-tint hover:text-kumo-default aria-selected:text-kumo-default aria-selected:hover:bg-kumo-tint aria-selected:font-medium",
                isUnderline && (isSm ? "px-1.5 py-2.5" : "px-2 py-3"),
                tab.className,
            )}
        >
            {tab.label}
        </TabsPrimitive.Tab>
    );
}

// ─── Horizontal drag-to-scroll ────────────────────────────────────────

/**
 * Enables mouse drag to horizontally scroll the tab list.
 * Touch devices keep native horizontal overflow scrolling and inertia.
 */
function useHorizontalDragScroll(
    ref: React.RefObject<HTMLElement | null>,
    enabled: boolean,
) {
    const dragState = useRef<{
        pointerId: number;
        startX: number;
        scrollLeft: number;
        dragging: boolean;
    } | null>(null);
    const shouldSuppressClick = useRef(false);

    return () => ({
        onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
            const el = ref.current;
            if (!el || !enabled) return;
            if (event.pointerType !== "mouse" || event.button !== 0) return;

            dragState.current = {
                pointerId: event.pointerId,
                startX: event.clientX,
                scrollLeft: el.scrollLeft,
                dragging: false,
            };
            shouldSuppressClick.current = false;
        },
        onPointerMoveCapture: (event: PointerEvent<HTMLElement>) => {
            const el = ref.current;
            const state = dragState.current;
            if (
                !el ||
                !enabled ||
                !state ||
                state.pointerId !== event.pointerId
            )
                return;

            const movementX = event.clientX - state.startX;
            if (!state.dragging) {
                if (Math.abs(movementX) <= 3) return;
                state.dragging = true;
                shouldSuppressClick.current = true;
                el.setPointerCapture(event.pointerId);
            }

            event.preventDefault();
            el.scrollLeft = state.scrollLeft - movementX;
        },
        onPointerUpCapture: (event: PointerEvent<HTMLElement>) => {
            const el = ref.current;
            const state = dragState.current;
            if (!el || !state || state.pointerId !== event.pointerId) return;

            dragState.current = null;
            if (el.hasPointerCapture(event.pointerId)) {
                el.releasePointerCapture(event.pointerId);
            }
            if (shouldSuppressClick.current) {
                window.setTimeout(() => {
                    shouldSuppressClick.current = false;
                }, 0);
            }
        },
        onPointerCancelCapture: (event: PointerEvent<HTMLElement>) => {
            const el = ref.current;
            const state = dragState.current;
            if (!el || !state || state.pointerId !== event.pointerId) return;

            dragState.current = null;
            if (el.hasPointerCapture(event.pointerId)) {
                el.releasePointerCapture(event.pointerId);
            }
        },
        onClickCapture: (event: MouseEvent<HTMLElement>) => {
            if (!shouldSuppressClick.current) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            shouldSuppressClick.current = false;
        },
    });
}

// ─── Overflow detection ───────────────────────────────────────────────

/**
 * Detects whether the element's content overflows horizontally.
 * Returns a ref to attach and a boolean for conditional rendering.
 * The `data-overflowing` attribute drives the scroll-fade CSS.
 */
function useOverflowDetect(enabled: boolean) {
    const ref = useRef<HTMLDivElement>(null);
    const [isOverflowing, setIsOverflowing] = useState(false);

    useEffect(() => {
        if (!enabled) return;
        const el = ref.current;
        if (!el) return;

        const check = () => setIsOverflowing(el.scrollWidth > el.clientWidth);

        const ro = new ResizeObserver(check);
        ro.observe(el);
        const frame = requestAnimationFrame(check);

        return () => {
            cancelAnimationFrame(frame);
            ro.disconnect();
        };
    }, [enabled]);

    return { ref, isOverflowing };
}
