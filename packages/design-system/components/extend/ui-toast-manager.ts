import type * as React from "react";

type ToastTone = "error" | "info" | "success";
interface ToastItem {
    id: number;
    createdAt: number;
    title: React.ReactNode;
    type?: ToastTone;
}
function createToastManager() {
    let nextId = 1;
    let items: ToastItem[] = [];
    const listeners = new Set<() => void>();
    const emit = () =>
        listeners.forEach((listener) => {
            listener();
        });

    return {
        add(item: Omit<ToastItem, "id" | "createdAt">) {
            const id = nextId++;
            items = [...items, { ...item, id, createdAt: Date.now() }];
            emit();

            return id;
        },
        getSnapshot: () => items,
        remove(id: number) {
            items = items.filter((item) => item.id !== id);
            emit();
        },
        subscribe(listener: () => void) {
            listeners.add(listener);

            return () => listeners.delete(listener);
        },
    };
}
export const ToastPrimitive = { createToastManager };
export type ToastManager = ReturnType<typeof createToastManager>;
