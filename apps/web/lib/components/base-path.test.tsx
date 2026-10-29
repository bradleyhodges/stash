import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { SkipLink } from "../../app/components/layout/skip-link";

vi.mock("next/navigation", () => ({ usePathname: () => "/wealth/accounts" }));

afterEach(() => {
    document.head.querySelectorAll("base").forEach((base) => {
        base.remove();
    });
    vi.resetModules();
});

it.each([
    [null, "", "/"],
    ["/", "", "/"],
    ["/stash///", "/stash", "/stash/"],
])(
    "resolves the document base %s without depending on the current route",
    async (href, path, url) => {
        if (href !== null) {
            const base = document.createElement("base");
            base.href = href;
            document.head.append(base);
        }
        const resolved = await import("../basePath");
        expect(resolved.BASE_PATH).toBe(path);
        expect(resolved.BASE_URL).toBe(url);
    },
);

it("skips to main content without navigating to the document base", async () => {
    const base = document.createElement("base");
    base.href = "/";
    document.head.append(base);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
        await act(async () =>
            root.render(
                <>
                    <SkipLink />
                    <main id="main-content" tabIndex={-1} />
                </>,
            ),
        );
        const main = container.querySelector("main");
        const link = container.querySelector("a");
        if (!main || !link)
            throw new Error("Missing skip link or main content");
        const scroll = vi.fn();
        main.scrollIntoView = scroll;
        expect(new URL(link.href).pathname).toBe("/wealth/accounts");
        const event = new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
        });
        await act(async () => {
            link.dispatchEvent(event);
        });
        expect(event.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(main);
        expect(scroll).toHaveBeenCalledOnce();
    } finally {
        await act(async () => root.unmount());
        container.remove();
    }
});
