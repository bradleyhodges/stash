import { FileThumbnail } from "@repo/design-system/components/extend/file-thumbnail";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let container: HTMLDivElement;
let root: Root;
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    frames = new Map();
    nextFrame = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
        frames.set(++nextFrame, callback);

        return nextFrame;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
        frames.delete(id);
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});
async function render(url: string) {
    await act(async () =>
        root.render(
            <FileThumbnail
                file={{ name: "test.pdf", type: "application/pdf" }}
                previewImageUrl={url}
            />,
        ),
    );
}
function image() {
    const image = container.querySelector("img");
    if (!image) throw new Error("Missing thumbnail image");

    return image;
}
async function loaded() {
    Object.defineProperties(image(), {
        naturalWidth: { value: 20, configurable: true },
        naturalHeight: { value: 10, configurable: true },
    });
    await act(async () => image().dispatchEvent(new Event("load")));
}
async function frame() {
    const pending = [...frames.values()];
    frames.clear();
    await act(async () =>
        pending.forEach((callback) => {
            callback(0);
        }),
    );
}
it("reveals a decoded image after the two scheduled paint frames", async () => {
    await render("blob:pass4-reveal");
    await loaded();
    expect(image().className).toContain("opacity-0");
    await frame();
    expect(image().className).toContain("opacity-0");
    await frame();
    expect(image().className).toContain("opacity-100");
});
it("cancels the previous URL reveal when the source changes", async () => {
    await render("blob:pass4-old");
    await loaded();
    expect(frames.size).toBe(1);
    await render("blob:pass4-new");
    expect(frames.size).toBe(0);
    await frame();
    expect(image().className).toContain("opacity-0");
    await loaded();
    await frame();
    await frame();
    expect(image().className).toContain("opacity-100");
});
it("clears pending animation when an image fails or the thumbnail unmounts", async () => {
    await render("blob:pass4-fail");
    await loaded();
    await act(async () => image().dispatchEvent(new Event("error")));
    expect(frames.size).toBe(0);
    expect(container.querySelector("[aria-hidden=true]")).not.toBeNull();
    await render("blob:pass4-unmount");
    await loaded();
    expect(frames.size).toBe(1);
    await act(async () => root.render(null));
    expect(frames.size).toBe(0);
});
