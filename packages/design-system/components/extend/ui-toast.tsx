"use client";

import { cn } from "@repo/design-system/lib/utils";
import * as React from "react";
import { createPortal } from "react-dom";

import type { ToastManager } from "./ui-toast-manager";

export { ToastPrimitive } from "./ui-toast-manager";
export function ToastProvider({
    children,
    limit = 3,
    portalProps,
    timeout = 5000,
    toastManager,
    viewportProps,
}: {
    children: React.ReactNode;
    limit?: number;
    portalProps?: {
        container?: Element | DocumentFragment | null;
    };
    timeout?: number;
    toastManager: ToastManager;
    viewportProps?: React.ComponentProps<"div">;
}) {
    const items = React.useSyncExternalStore(
        toastManager.subscribe,
        toastManager.getSnapshot,
        toastManager.getSnapshot,
    );
    React.useEffect(() => {
        const timers = items.map((item) =>
            window.setTimeout(
                () => toastManager.remove(item.id),
                Math.max(0, item.createdAt + timeout - Date.now()),
            ),
        );

        return () =>
            timers.forEach((timer) => {
                window.clearTimeout(timer);
            });
    }, [items, limit, timeout, toastManager]);
    const viewport = (
        <div
            {...viewportProps}
            className={cn(
                "pointer-events-none absolute right-3 bottom-3 z-50 flex w-80 max-w-[calc(100%-1.5rem)] flex-col gap-2",
                viewportProps?.className,
            )}
        >
            {items.slice(-limit).map((item) => (
                <div
                    key={item.id}
                    role={item.type === "error" ? "alert" : "status"}
                    className="pointer-events-auto rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
                >
                    {item.title}
                </div>
            ))}
        </div>
    );
    const container = portalProps?.container;

    return (
        <>
            {children}
            {container ? createPortal(viewport, container) : viewport}
        </>
    );
}
