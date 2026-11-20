import { useTickingLabel } from "@repo/design-system/components/time/use-ticking-label";
import { act, Suspense, startTransition } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const Label = ({
    compute,
    suspend,
}: {
    compute: () => { text: string; ttl: number };
    suspend?: () => never;
}) => {
    const label = useTickingLabel(compute, "unchanged-inputs");
    suspend?.();

    return <span>{label?.text}</span>;
};

it("keeps the committed clock callback during suspended rendering and releases its timer", async () => {
    vi.useFakeTimers();
    const initial = vi.fn(() => ({ text: "Committed", ttl: 1000 }));
    const next = vi.fn(() => ({ text: "Uncommitted", ttl: 1000 }));
    const pending = new Promise<never>(() => {});
    const suspend = vi.fn((): never => {
        throw pending;
    });
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
        await act(async () =>
            root.render(
                <Suspense>
                    <Label compute={initial} />
                </Suspense>,
            ),
        );
        await act(async () => {
            startTransition(() =>
                root.render(
                    <Suspense>
                        <Label compute={next} suspend={suspend} />
                    </Suspense>,
                ),
            );
        });
        expect(suspend).toHaveBeenCalled();
        await act(async () => vi.advanceTimersByTime(1000));
        expect(initial).toHaveBeenCalledTimes(2);
        expect(next).not.toHaveBeenCalled();
        expect(container.textContent).toBe("Committed");
    } finally {
        await act(async () => root.unmount());
        const calls = initial.mock.calls.length;
        await act(async () => {
            vi.runOnlyPendingTimers();
            document.dispatchEvent(new Event("visibilitychange"));
        });
        expect(initial).toHaveBeenCalledTimes(calls);
        expect(next).not.toHaveBeenCalled();
        container.remove();
        vi.useRealTimers();
    }
});
