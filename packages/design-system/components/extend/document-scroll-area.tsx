"use client";

import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import {
    ScrollArea as InlineScrollArea,
    ScrollBar,
} from "@repo/design-system/components/ui/scroll-area";
import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";

export function DocumentScrollArea({
    className,
    children,
    orientation = "both",
    scrollFade = false,
    scrollbarGutter = false,
    scrollbarOverflowOnly = false,
    viewportClassName,
    viewportProps,
    viewportRef,
    ...props
}: DocumentScrollAreaProps) {
    const {
        className: viewportPropsClassName,
        ref: viewportPropsRef,
        ...resolvedViewportProps
    } = viewportProps ?? {};
    const composedViewportRef = React.useMemo(
        () => composeDocumentRefs(viewportPropsRef, viewportRef),
        [viewportPropsRef, viewportRef],
    );

    if (
        !needsManagedViewport({
            viewportProps,
            viewportRef,
            viewportClassName,
            scrollFade,
            scrollbarGutter,
            scrollbarOverflowOnly,
        })
    ) {
        return (
            <InlineScrollArea
                {...props}
                className={cn(
                    "size-full min-h-0",
                    orientation === "horizontal" &&
                        "*:data-[orientation=vertical]:hidden",
                    className,
                )}
            >
                {children}
                {orientation !== "vertical" ? (
                    <ScrollBar orientation="horizontal" />
                ) : null}
            </InlineScrollArea>
        );
    }

    return (
        <ScrollAreaPrimitive.Root
            className={cn(
                "size-full min-h-0",
                scrollbarOverflowOnly &&
                    "[&:not(:has([data-slot=scroll-area-viewport][data-has-overflow-x]))_[data-orientation=horizontal]]:hidden [&:not(:has([data-slot=scroll-area-viewport][data-has-overflow-y]))_[data-orientation=vertical]]:hidden",
                className,
            )}
            {...props}
        >
            <ScrollAreaPrimitive.Viewport
                {...resolvedViewportProps}
                ref={composedViewportRef}
                className={cn(
                    "h-full rounded-[inherit] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    scrollFade &&
                        "mask-t-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-y-start)))] mask-r-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-x-end)))] mask-b-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-y-end)))] mask-l-from-[calc(100%-min(var(--fade-size),var(--scroll-area-overflow-x-start)))] [--fade-size:1.5rem]",
                    scrollbarGutter && orientation !== "vertical" && "pb-3.5",
                    scrollbarGutter && orientation !== "horizontal" && "pe-3.5",
                    viewportPropsClassName,
                    viewportClassName,
                )}
                data-slot="scroll-area-viewport"
            >
                {children}
            </ScrollAreaPrimitive.Viewport>
            <DocumentScrollbars orientation={orientation} />
        </ScrollAreaPrimitive.Root>
    );
}
export type DocumentScrollAreaProps = ScrollAreaPrimitive.Root.Props & {
    orientation?: "vertical" | "horizontal" | "both";
    scrollFade?: boolean;
    scrollbarGutter?: boolean;
    scrollbarOverflowOnly?: boolean;
    viewportClassName?: string;
    viewportProps?: ScrollAreaPrimitive.Viewport.Props;
    viewportRef?: React.Ref<HTMLDivElement>;
};
function composeDocumentRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
    return (node: T | null) => {
        for (const ref of refs) {
            if (!ref) continue;
            if (typeof ref === "function") ref(node);
            else ref.current = node;
        }
    };
}

function needsManagedViewport(props: DocumentScrollAreaProps) {
    return Boolean(
        props.viewportProps ||
            props.viewportRef ||
            props.viewportClassName ||
            props.scrollFade ||
            props.scrollbarGutter ||
            props.scrollbarOverflowOnly,
    );
}
function DocumentScrollbars({
    orientation,
}: {
    orientation: "vertical" | "horizontal" | "both";
}) {
    return (
        <>
            {orientation !== "horizontal" ? (
                <ScrollBar orientation="vertical" />
            ) : null}
            {orientation !== "vertical" ? (
                <ScrollBar orientation="horizontal" />
            ) : null}
            {orientation === "both" ? <ScrollAreaPrimitive.Corner /> : null}
        </>
    );
}
