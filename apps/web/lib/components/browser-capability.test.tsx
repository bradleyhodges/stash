import { useBrowserCapability } from "@repo/design-system/hooks/use-browser-capability";
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

it("hydrates browser-only controls from the same initial HTML", async () => {
    const snapshots: boolean[] = [];
    function Capability() {
        const supported = useBrowserCapability(() => true);
        snapshots.push(supported);

        return supported ? (
            <button type="button">Use browser feature</button>
        ) : null;
    }
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Capability />);
    expect(container.innerHTML).toBe("");
    expect(snapshots).toEqual([false]);
    snapshots.length = 0;
    document.body.append(container);
    const onRecoverableError = vi.fn();
    let root: Root | undefined;
    try {
        await act(async () => {
            root = hydrateRoot(container, <Capability />, {
                onRecoverableError,
            });
        });
        expect(snapshots[0]).toBe(false);
        expect(snapshots).toContain(true);
        expect(container.querySelector("button")?.textContent).toBe(
            "Use browser feature",
        );
        expect(onRecoverableError).not.toHaveBeenCalled();
    } finally {
        await act(async () => root?.unmount());
        container.remove();
    }
});
