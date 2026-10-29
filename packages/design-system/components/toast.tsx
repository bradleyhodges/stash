"use client";

import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import {
    IconAlertOctagon,
    IconAlertTriangle,
    IconCircleCheck,
    IconInfoCircle,
    IconLoader,
} from "@tabler/icons-react";

import { cn } from "../lib/utils";
import { anchoredToastManager, toastManager } from "./toast-manager";
import {
    ToastProvider as BaseToastProvider,
    Toast,
    ToastAction,
    ToastClose,
    ToastContent,
    ToastDescription,
    ToastPortal,
    ToastTitle,
    ToastViewport,
    useToastManager,
} from "./ui/toast";

export { anchoredToastManager, toastManager } from "./toast-manager";
export {
    createToastManager,
    Toast,
    ToastAction,
    ToastClose,
    ToastContent,
    ToastDescription,
    Toaster,
    ToastPortal,
    ToastTitle,
    ToastViewport,
    toast,
    useToastManager,
} from "./ui/toast";
export type ToastPosition =
    | "top-left"
    | "top-center"
    | "top-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right";

const icons = {
    success: IconCircleCheck,
    info: IconInfoCircle,
    warning: IconAlertTriangle,
    error: IconAlertOctagon,
    loading: IconLoader,
};

function ToastIcon({ type }: { type?: string }) {
    if (!type || !(type in icons)) return null;
    const Icon = icons[type as keyof typeof icons];

    return (
        <Icon
            aria-hidden="true"
            className={cn(
                "size-4 shrink-0",
                type === "loading" && "animate-spin",
                type === "error" && "text-destructive",
            )}
        />
    );
}

/** Retain the existing provider-plus-viewport API and position options. */
export function ToastProvider({
    children,
    position = "bottom-right",
    toastManager: manager = toastManager,
    ...props
}: ToastPrimitive.Provider.Props & { position?: ToastPosition }) {
    return (
        <BaseToastProvider toastManager={manager} {...props}>
            {children}
            <PositionedToasts position={position} />
        </BaseToastProvider>
    );
}

function PositionedToasts({ position }: { position: ToastPosition }) {
    const { toasts } = useToastManager();
    const top = position.startsWith("top");

    return (
        <ToastPortal>
            <ToastViewport
                data-position={position}
                className={cn(
                    position.endsWith("left") && "sm:right-auto sm:left-4",
                    position.endsWith("center") &&
                        "sm:right-auto sm:left-1/2 sm:-translate-x-1/2",
                    top && "top-4 bottom-auto",
                )}
            >
                {toasts.map((item) => (
                    <Toast
                        key={item.id}
                        toast={item}
                        swipeDirection={
                            top
                                ? ["up", "left", "right"]
                                : ["down", "left", "right"]
                        }
                        className={cn(
                            "rounded-lg motion-reduce:transition-none",
                            top &&
                                "top-0 bottom-auto origin-top transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+(var(--toast-index)*var(--peek))+(var(--shrink)*var(--height))))_scale(var(--scale))] [--offset-y:calc(var(--toast-offset-y)+calc(var(--toast-index)*var(--gap))+var(--toast-swipe-movement-y))] after:top-auto after:bottom-full data-starting-style:transform-[translateY(-150%)] [&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:transform-[translateY(-150%)]",
                        )}
                    >
                        <ToastContent className="px-3.5 py-3">
                            <ToastIcon type={item.type} />
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                                <ToastTitle />
                                <ToastDescription />
                            </div>
                            {item.actionProps && <ToastAction />}
                            <ToastClose />
                        </ToastContent>
                    </Toast>
                ))}
            </ToastViewport>
        </ToastPortal>
    );
}

export function AnchoredToastProvider({
    children,
    toastManager: manager = anchoredToastManager,
    ...props
}: ToastPrimitive.Provider.Props) {
    return (
        <BaseToastProvider toastManager={manager} {...props}>
            {children}
            <AnchoredToasts />
        </BaseToastProvider>
    );
}

function AnchoredToasts() {
    const { toasts } = useToastManager();

    return (
        <ToastPortal>
            <ToastPrimitive.Viewport
                data-slot="toast-viewport-anchored"
                className="outline-none"
            >
                {toasts
                    .filter((item) => item.positionerProps?.anchor)
                    .map((item) => {
                        const tooltipStyle = item.data?.tooltipStyle === true;

                        return (
                            <ToastPrimitive.Positioner
                                key={item.id}
                                toast={item}
                                sideOffset={
                                    item.positionerProps?.sideOffset ?? 4
                                }
                                className="z-50 max-w-[min(--spacing(64),var(--available-width))]"
                            >
                                <ToastPrimitive.Root
                                    toast={item}
                                    data-slot="toast-popup"
                                    className={cn(
                                        "relative rounded-lg border bg-popover text-popover-foreground shadow-lg transition-[scale,opacity] data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0 motion-reduce:transition-none",
                                        tooltipStyle &&
                                            "rounded-md text-xs shadow-md shadow-black/5",
                                    )}
                                >
                                    <ToastContent
                                        className={cn(
                                            "pointer-events-auto",
                                            tooltipStyle
                                                ? "px-2 py-1"
                                                : "px-3.5 py-3",
                                        )}
                                    >
                                        {!tooltipStyle && (
                                            <ToastIcon type={item.type} />
                                        )}
                                        <div>
                                            <ToastTitle />
                                            {!tooltipStyle && (
                                                <ToastDescription />
                                            )}
                                        </div>
                                        {!tooltipStyle && item.actionProps && (
                                            <ToastAction />
                                        )}
                                    </ToastContent>
                                </ToastPrimitive.Root>
                            </ToastPrimitive.Positioner>
                        );
                    })}
            </ToastPrimitive.Viewport>
        </ToastPortal>
    );
}
