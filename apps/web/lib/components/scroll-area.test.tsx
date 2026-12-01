import { ScrollArea } from "@repo/design-system/components/scroll-area";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

it.each(["touch", "desktop"])(
    "only puts an overflowing %s viewport in the tab order as its contents and size change",
    async (mode) => {
        const observed = new Map<Element, ResizeObserverCallback>();
        vi.stubGlobal(
            "ResizeObserver",
            class {
                private readonly elements = new Set<Element>();
                constructor(
                    private readonly callback: ResizeObserverCallback,
                ) {}
                observe(element: Element) {
                    observed.set(element, this.callback);
                    this.elements.add(element);
                }
                disconnect() {
                    for (const element of this.elements)
                        observed.delete(element);
                }
                unobserve(element: Element) {
                    this.elements.delete(element);
                    observed.delete(element);
                }
            },
        );
        vi.stubGlobal("matchMedia", () => ({
            matches: mode === "touch",
            addEventListener: vi.fn(),
        }));
        vi.stubGlobal("ontouchstart", null);
        const container = document.createElement("div");
        document.body.append(container);
        const root = createRoot(container);
        try {
            await act(async () =>
                root.render(
                    <>
                        <h2 id="log-heading">Application logs</h2>
                        <ScrollArea
                            aria-labelledby="log-heading"
                            maskHeight={0}
                        >
                            <p>Recorded activity</p>
                        </ScrollArea>
                    </>,
                ),
            );

            const viewport = container.querySelector<HTMLDivElement>(
                '[data-slot="scroll-area-viewport"]',
            );
            const content = viewport?.firstElementChild;
            if (!viewport || !content) throw new Error("Missing scroll area");
            expect(viewport.hasAttribute("tabindex")).toBe(false);
            expect(observed.has(content)).toBe(true);
            expect(observed.has(viewport)).toBe(true);

            const resize = async (
                target: Element,
                dimensions: Record<string, number>,
            ) => {
                for (const [key, value] of Object.entries(dimensions))
                    Object.defineProperty(viewport, key, {
                        configurable: true,
                        value,
                    });
                const callback = observed.get(target);
                if (!callback) throw new Error("Missing resize observation");
                await act(async () => callback([], {} as ResizeObserver));
            };

            await resize(content, {
                clientHeight: 100,
                scrollHeight: 150,
                clientWidth: 100,
                scrollWidth: 100,
            });
            expect(viewport.tabIndex).toBe(0);
            expect(viewport.getAttribute("role")).toBe("region");
            expect(viewport.getAttribute("aria-labelledby")).toBe(
                "log-heading",
            );
            viewport.focus();
            expect(document.activeElement).toBe(viewport);

            await resize(viewport, { clientHeight: 150 });
            expect(viewport.hasAttribute("tabindex")).toBe(false);
            expect(viewport.hasAttribute("role")).toBe(false);

            await resize(content, { scrollWidth: 101 });
            expect(viewport.tabIndex).toBe(0);
            await resize(content, { scrollWidth: 100 });
            expect(viewport.hasAttribute("tabindex")).toBe(false);
        } finally {
            await act(async () => root.unmount());
            container.remove();
            vi.unstubAllGlobals();
        }
        expect(observed.size).toBe(0);
    },
);
