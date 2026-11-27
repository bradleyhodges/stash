import { Carousel } from "@repo/design-system/components/ui/carousel";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const { api, listeners } = vi.hoisted(() => {
    const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    const api = {
        canScrollPrev: () => false,
        canScrollNext: () => false,
        on(event: string, handler: (...args: unknown[]) => void) {
            const handlers = listeners.get(event) ?? new Set();
            handlers.add(handler);
            listeners.set(event, handlers);

            return api;
        },
        off(event: string, handler: (...args: unknown[]) => void) {
            listeners.get(event)?.delete(handler);

            return api;
        },
        scrollPrev() {},
        scrollNext() {},
    };

    return { api, listeners };
});

vi.mock(
    "../../../../packages/design-system/node_modules/embla-carousel-react/esm/embla-carousel-react.esm.js",
    () => ({
        default: () => [() => {}, api],
    }),
);

it("releases every carousel subscription after StrictMode remount and unmount", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
        await act(async () =>
            root.render(
                <StrictMode>
                    <Carousel />
                </StrictMode>,
            ),
        );
        expect(listeners.get("select")?.size).toBe(1);
        expect(listeners.get("reInit")?.size).toBe(1);
    } finally {
        await act(async () => root.unmount());
        container.remove();
    }
    expect(listeners.get("select")?.size).toBe(0);
    expect(listeners.get("reInit")?.size).toBe(0);
});

it("releases the exposed engine when its owner changes or the carousel unmounts", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const firstOwner = vi.fn();
    const secondOwner = vi.fn();
    try {
        await act(async () => root.render(<Carousel setApi={firstOwner} />));
        expect(firstOwner).toHaveBeenLastCalledWith(api);
        await act(async () => root.render(<Carousel setApi={secondOwner} />));
        expect(firstOwner).toHaveBeenLastCalledWith(undefined);
        expect(secondOwner).toHaveBeenLastCalledWith(api);
    } finally {
        await act(async () => root.unmount());
        container.remove();
    }
    expect(secondOwner).toHaveBeenLastCalledWith(undefined);
});
