import { DocumentScrollArea } from "@repo/design-system/components/extend/document-scroll-area";
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    Object.defineProperty(Element.prototype, "getAnimations", {
        configurable: true,
        value: () => [],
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
it("composes caller viewport refs and forwards viewport events and content", async () => {
    const viewportRef = createRef<HTMLDivElement>();
    const externalRef = vi.fn();
    const scroll = vi.fn();
    await act(async () =>
        root.render(
            <DocumentScrollArea
                viewportRef={viewportRef}
                viewportProps={{
                    ref: externalRef,
                    onScroll: scroll,
                    "aria-label": "Document pages",
                }}
                orientation="vertical"
                scrollFade
            >
                <button type="button">Page content</button>
            </DocumentScrollArea>,
        ),
    );
    expect(viewportRef.current).not.toBeNull();
    expect(externalRef).toHaveBeenCalledWith(viewportRef.current);
    expect(viewportRef.current?.getAttribute("aria-label")).toBe(
        "Document pages",
    );
    expect(viewportRef.current?.textContent).toContain("Page content");
    await act(async () =>
        viewportRef.current?.dispatchEvent(
            new Event("scroll", { bubbles: true }),
        ),
    );
    expect(scroll).toHaveBeenCalledOnce();
    await act(async () => root.unmount());
    expect(viewportRef.current).toBeNull();
    expect(externalRef).toHaveBeenLastCalledWith(null);
    root = createRoot(container);
});
it("retains the plain scroll-area path when no viewport customization is requested", async () => {
    await act(async () =>
        root.render(
            <DocumentScrollArea orientation="horizontal">
                <span>Document body</span>
            </DocumentScrollArea>,
        ),
    );
    expect(container.textContent).toContain("Document body");
});
