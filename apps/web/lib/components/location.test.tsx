import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    afterEach,
    beforeAll,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import {
    getLocation,
    subscribeLocation,
    useLocation,
    writeLocation,
} from "../navigation/location";

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

beforeEach(() => {
    window.history.replaceState({}, "", "/budget?period=monthly");
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
});

function Location() {
    return <output>{useLocation()}</output>;
}

describe("local navigation", () => {
    it("updates subscribers immediately and does not duplicate the current entry", async () => {
        const listener = vi.fn();
        const unsubscribe = subscribeLocation(listener);
        const push = vi.spyOn(window.history, "pushState");
        await act(async () => root.render(<Location />));
        await act(async () => writeLocation("/budget?period=monthly#items"));
        expect(getLocation()).toBe("/budget?period=monthly#items");
        expect(container.textContent).toBe(getLocation());
        expect(listener).toHaveBeenCalledTimes(1);
        writeLocation(getLocation());
        expect(push).toHaveBeenCalledTimes(1);
        unsubscribe();
        await act(async () => writeLocation("/budget#overview", "replace"));
        expect(listener).toHaveBeenCalledTimes(1);
    });

    it("retains app history state while letting Next restore its router markers", () => {
        const tree = { tree: ["budget"] };
        window.history.replaceState(
            {
                __NA: true,
                __PRIVATE_NEXTJS_INTERNALS_TREE: tree,
                stash: { origin: "/budget" },
            },
            "",
        );
        const push = vi.spyOn(window.history, "pushState");
        writeLocation("/budget#items");
        expect(push.mock.calls[0]?.[0]).toEqual({
            __PRIVATE_NEXTJS_INTERNALS_TREE: tree,
            stash: { origin: "/budget" },
        });
    });

    it("reacts to native history and hash events and cleans up listeners", async () => {
        await act(async () => root.render(<Location />));
        await act(async () => {
            window.history.replaceState({}, "", "/budget#items");
            window.dispatchEvent(new PopStateEvent("popstate"));
        });
        expect(container.textContent).toBe("/budget#items");
        await act(async () => {
            window.history.replaceState({}, "", "/budget#overview");
            window.dispatchEvent(new HashChangeEvent("hashchange"));
        });
        expect(container.textContent).toBe("/budget#overview");
        const listener = vi.fn();
        const unsubscribe = subscribeLocation(listener);
        unsubscribe();
        window.dispatchEvent(new PopStateEvent("popstate"));
        expect(listener).not.toHaveBeenCalled();
    });

    it.each([
        "https://example.org/budget",
        "//example.org/budget",
        "javascript:alert(1)",
    ])("rejects foreign or unsafe destination %s", (href) => {
        expect(() => writeLocation(href)).toThrow();
        expect(getLocation()).toBe("/budget?period=monthly");
    });
});
