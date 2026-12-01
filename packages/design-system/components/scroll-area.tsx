"use client";

import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";
import * as React from "react";

import { useTouchPrimary } from "../hooks/use-touch-primary";
import { cn } from "../lib/utils";

const ScrollAreaContext = React.createContext<boolean>(false);
interface Mask {
    top: boolean;
    bottom: boolean;
    left: boolean;
    right: boolean;
}

interface ScrollState extends Mask {
    overflowing: boolean;
}

/** Measure viewport and content independently so an asynchronous content resize updates keyboard access. */
const useScrollState = (isTouch: boolean) => {
    const [showMask, setShowMask] = React.useState<ScrollState>({
        top: false,
        bottom: false,
        left: false,
        right: false,
        overflowing: false,
    });
    const viewportRef = React.useRef<HTMLDivElement>(null);
    const contentRef = React.useRef<HTMLDivElement>(null);

    const checkScrollability = React.useCallback(() => {
        const element = viewportRef.current;
        if (!element) return;

        const {
            scrollTop,
            scrollLeft,
            scrollWidth,
            clientWidth,
            scrollHeight,
            clientHeight,
        } = element;
        const next = {
            top: scrollTop > 0,
            bottom: scrollTop + clientHeight < scrollHeight - 1,
            left: scrollLeft > 0,
            right: scrollLeft + clientWidth < scrollWidth - 1,
            overflowing:
                scrollWidth > clientWidth || scrollHeight > clientHeight,
        };
        setShowMask((previous) =>
            previous.top === next.top &&
            previous.bottom === next.bottom &&
            previous.left === next.left &&
            previous.right === next.right &&
            previous.overflowing === next.overflowing
                ? previous
                : next,
        );
    }, []);

    React.useEffect(() => {
        if (typeof window === "undefined") return;

        const element = viewportRef.current;
        if (!element) return;

        const controller = new AbortController();
        const { signal } = controller;

        const resizeObserver = new ResizeObserver(checkScrollability);
        resizeObserver.observe(element);
        // Radix supplies its own content wrapper on desktop.
        const content = contentRef.current ?? element.firstElementChild;
        if (content) resizeObserver.observe(content);

        element.addEventListener("scroll", checkScrollability, { signal });
        window.addEventListener("resize", checkScrollability, { signal });

        // Run an initial check whenever dependencies change (including pointer mode)
        checkScrollability();

        return () => {
            controller.abort();
            resizeObserver.disconnect();
        };
    }, [checkScrollability, isTouch]);

    return { showMask, viewportRef, contentRef };
};

const ScrollArea = React.forwardRef<
    React.ComponentRef<typeof ScrollAreaPrimitive.Root>,
    React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> & {
        viewportClassName?: string;
        /**
         * `maskHeight` is the height of the mask in pixels.
         * pass `0` to disable the mask
         * @default 30
         */
        maskHeight?: number;
        maskClassName?: string;
    }
>(
    (
        {
            className,
            children,
            scrollHideDelay = 0,
            viewportClassName,
            maskClassName,
            maskHeight = 30,
            ...props
        },
        ref,
    ) => {
        const isTouch = useTouchPrimary();
        const { showMask, viewportRef, contentRef } = useScrollState(isTouch);

        // Apply the region name to the viewport that accepts keyboard scrolling.
        const viewAccessibility:
            | React.HTMLAttributes<HTMLDivElement>
            | undefined = showMask.overflowing
            ? {
                  role: "region",
                  "aria-label": props["aria-label"] || "Scrollable content",
                  "aria-labelledby": props["aria-labelledby"],
                  "aria-describedby": props["aria-describedby"],
                  tabIndex: 0,
              }
            : undefined;
        const rootNaming =
            viewAccessibility && !props.role
                ? {
                      "aria-label": undefined,
                      "aria-labelledby": undefined,
                      "aria-describedby": undefined,
                  }
                : undefined;

        return (
            <ScrollAreaContext.Provider value={isTouch}>
                {isTouch ? (
                    <div
                        ref={ref}
                        role={viewAccessibility ? undefined : "group"}
                        data-slot="scroll-area"
                        className={cn("relative overflow-hidden", className)}
                        {...props}
                        {...rootNaming}
                    >
                        <div
                            ref={viewportRef}
                            data-slot="scroll-area-viewport"
                            className={cn(
                                "size-full overflow-auto rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                                viewportClassName,
                            )}
                            {...viewAccessibility}
                        >
                            <div
                                ref={contentRef}
                                className="flow-root min-w-fit"
                            >
                                {children}
                            </div>
                        </div>

                        {maskHeight > 0 && (
                            <ScrollMask
                                showMask={showMask}
                                className={maskClassName}
                                maskHeight={maskHeight}
                            />
                        )}
                    </div>
                ) : (
                    <ScrollAreaPrimitive.Root
                        ref={ref}
                        data-slot="scroll-area"
                        scrollHideDelay={scrollHideDelay}
                        className={cn("relative overflow-hidden", className)}
                        {...props}
                        {...rootNaming}
                    >
                        <ScrollAreaPrimitive.Viewport
                            ref={viewportRef}
                            data-slot="scroll-area-viewport"
                            className={cn(
                                "size-full rounded-[inherit] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                                viewportClassName,
                            )}
                            {...viewAccessibility}
                        >
                            {children}
                        </ScrollAreaPrimitive.Viewport>

                        {maskHeight > 0 && (
                            <ScrollMask
                                showMask={showMask}
                                className={maskClassName}
                                maskHeight={maskHeight}
                            />
                        )}
                        <ScrollBar />
                        <ScrollAreaPrimitive.Corner />
                    </ScrollAreaPrimitive.Root>
                )}
            </ScrollAreaContext.Provider>
        );
    },
);

ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
    React.ComponentRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
    React.ComponentPropsWithoutRef<
        typeof ScrollAreaPrimitive.ScrollAreaScrollbar
    >
>(({ className, orientation = "vertical", ...props }, ref) => {
    const isTouch = React.useContext(ScrollAreaContext);

    if (isTouch) return null;

    return (
        <ScrollAreaPrimitive.ScrollAreaScrollbar
            ref={ref}
            orientation={orientation}
            data-slot="scroll-area-scrollbar"
            className={cn(
                "flex touch-none p-px transition-[colors] duration-150 select-none hover:bg-muted data-[state=hidden]:animate-out data-[state=hidden]:fade-out-0 data-[state=visible]:animate-in data-[state=visible]:fade-in-0 dark:hover:bg-muted/50",
                orientation === "vertical" &&
                    "h-full w-2.5 border-l border-l-transparent",
                orientation === "horizontal" &&
                    "h-2.5 flex-col border-t border-t-transparent px-1 pr-1.25",
                className,
            )}
            {...props}
        >
            <ScrollAreaPrimitive.ScrollAreaThumb
                data-slot="scroll-area-thumb"
                className={cn(
                    "relative flex-1 origin-center rounded-full bg-border transition-[scale]",
                    orientation === "vertical" && "my-1 active:scale-y-95",
                    orientation === "horizontal" && "active:scale-x-98",
                )}
            />
        </ScrollAreaPrimitive.ScrollAreaScrollbar>
    );
});

ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName;

const ScrollMask = ({
    showMask,
    maskHeight,
    className,
    ...props
}: React.ComponentProps<"div"> & {
    showMask: Mask;
    maskHeight: number;
}) => {
    return (
        <>
            <div
                {...props}
                aria-hidden="true"
                style={
                    {
                        "--top-fade-height": showMask.top
                            ? `${maskHeight}px`
                            : "0px",
                        "--bottom-fade-height": showMask.bottom
                            ? `${maskHeight}px`
                            : "0px",
                    } as React.CSSProperties
                }
                className={cn(
                    "pointer-events-none absolute inset-0 z-10",
                    "before:absolute before:inset-x-0 before:top-0 before:transition-[height,opacity] before:duration-300 before:content-['']",
                    "after:absolute after:inset-x-0 after:bottom-0 after:transition-[height,opacity] after:duration-300 after:content-['']",
                    "before:h-(--top-fade-height) after:h-(--bottom-fade-height)",
                    showMask.top ? "before:opacity-100" : "before:opacity-0",
                    showMask.bottom ? "after:opacity-100" : "after:opacity-0",
                    "before:bg-linear-to-b before:from-background before:to-transparent",
                    "after:bg-linear-to-t after:from-background after:to-transparent",
                    className,
                )}
            />
            <div
                {...props}
                aria-hidden="true"
                style={
                    {
                        "--left-fade-width": showMask.left
                            ? `${maskHeight}px`
                            : "0px",
                        "--right-fade-width": showMask.right
                            ? `${maskHeight}px`
                            : "0px",
                    } as React.CSSProperties
                }
                className={cn(
                    "pointer-events-none absolute inset-0 z-10",
                    "before:absolute before:inset-y-0 before:left-0 before:transition-[width,opacity] before:duration-300 before:content-['']",
                    "after:absolute after:inset-y-0 after:right-0 after:transition-[width,opacity] after:duration-300 after:content-['']",
                    "before:w-(--left-fade-width) after:w-(--right-fade-width)",
                    showMask.left ? "before:opacity-100" : "before:opacity-0",
                    showMask.right ? "after:opacity-100" : "after:opacity-0",
                    "before:bg-linear-to-r before:from-background before:to-transparent",
                    "after:bg-linear-to-l after:from-background after:to-transparent",
                    className,
                )}
            />
        </>
    );
};

export { ScrollArea, ScrollBar };
