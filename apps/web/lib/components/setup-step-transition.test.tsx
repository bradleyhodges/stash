import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { StepTransition } from "../../app/components/setup/step-transition";

const { animate, pending } = vi.hoisted(() => {
    const pending: {
        target: HTMLElement;
        values: Record<string, number | string>;
        finish: () => void;
        stop: ReturnType<typeof vi.fn>;
    }[] = [];
    const animate = vi.fn(
        (target: HTMLElement, values: Record<string, number | string>) => {
            let finish = () => {};
            const promise = new Promise<void>((resolve) => {
                finish = resolve;
            });
            const stop = vi.fn();
            pending.push({ target, values, finish, stop });

            return Object.assign(promise, { stop });
        },
    );

    return { animate, pending };
});

vi.mock("framer-motion", async (importOriginal) => {
    const motion = await importOriginal<typeof import("framer-motion")>();
    const { useRef } = await import("react");

    return {
        ...motion,
        useReducedMotion: () => false,
        useAnimate: () => [useRef(null), animate],
    };
});

afterEach(() => {
    vi.restoreAllMocks();
    animate.mockClear();
    pending.length = 0;
});

it("holds the old height through exit and completes resizing before entering in both directions", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
        function (this: HTMLElement) {
            const height = Number(
                this.querySelector("[data-height]")?.getAttribute(
                    "data-height",
                ),
            );

            return new DOMRect(0, 0, 400, height);
        },
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const render = (step: number) =>
        act(async () =>
            root.render(
                <StrictMode>
                    <StepTransition
                        step={step}
                        direction={step === 2 ? "forward" : "back"}
                    >
                        <div data-height={step === 1 ? 140 : 480}>
                            Step {step}
                        </div>
                    </StepTransition>
                </StrictMode>,
            ),
        );
    const finishNext = async () => {
        const animation = pending.shift();
        expect(animation).toBeDefined();
        await act(async () => animation?.finish());

        return animation;
    };

    try {
        await render(1);
        expect(pending).toHaveLength(0);
        for (const [step, oldHeight, newHeight, exitX] of [
            [2, 140, 480, -10],
            [1, 480, 140, 10],
        ]) {
            await render(step);
            expect(host.firstElementChild?.getAttribute("style")).toContain(
                `height: ${oldHeight}px`,
            );
            expect(pending).toHaveLength(1);
            expect(pending[0].values).toMatchObject({ opacity: 0, x: exitX });
            await finishNext();
            // StrictMode deliberately cancels and restarts the new child's effect.
            while (pending[0]?.stop.mock.calls.length) pending.shift();
            expect(pending).toHaveLength(1);
            expect(pending[0].values).toEqual({ height: newHeight });
            const incoming = host.querySelector("[data-height]")?.parentElement;
            expect(incoming?.style.opacity).toBe("0");
            expect(incoming?.inert).toBe(true);
            await finishNext();
            expect(pending).toHaveLength(1);
            expect(pending[0].values).toMatchObject({ opacity: 1, x: 0 });
            await finishNext();
            expect(host.firstElementChild?.getAttribute("style")).toContain(
                "height: auto",
            );
            expect(incoming?.inert).toBe(false);
        }
    } finally {
        await act(async () => root.unmount());
        host.remove();
    }
});
