import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { SkipLink } from "../../app/components/layout/skip-link";
import { useUnsavedBudget } from "../wealth/use-unsaved-budget";

vi.mock("next/navigation", () => ({
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(window.location.search),
}));

/** Mount the actual saving guard used by the budget editor. */
const SavingBudget = () => {
    useUnsavedBudget(true, undefined, true);

    return <main id="main-content" tabIndex={-1} />;
};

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

it("focuses the main content during a save without losing the active budget tab or filters", async () => {
    const base = document.createElement("base");
    base.href = "/";
    document.head.append(base);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const originalLocation = window.location.href;
    history.replaceState(
        null,
        "",
        "/budget?account=first&account=second#items",
    );
    try {
        await act(async () =>
            root.render(
                <>
                    <SkipLink />
                    <SavingBudget />
                </>,
            ),
        );
        const main = container.querySelector("main");
        const link = container.querySelector("a");
        if (!main || !link)
            throw new Error("Missing skip link or main content");
        const scroll = vi.fn();
        main.scrollIntoView = scroll;
        const target = new URL(link.href);
        expect(target.pathname + target.search + target.hash).toBe(
            "/budget?account=first&account=second#main-content",
        );
        // Check what reaches the browser without asking jsdom to open another tab.
        let interceptsModifiedClick = true;
        const observe = (event: MouseEvent) => {
            interceptsModifiedClick = event.defaultPrevented;
            event.preventDefault();
        };
        document.addEventListener("click", observe, { once: true });
        await act(async () => {
            link.dispatchEvent(
                new MouseEvent("click", {
                    bubbles: true,
                    cancelable: true,
                    ctrlKey: true,
                }),
            );
        });
        expect(interceptsModifiedClick).toBe(false);
        expect(scroll).not.toHaveBeenCalled();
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
        expect(window.location.hash).toBe("#items");
    } finally {
        await act(async () => root.unmount());
        container.remove();
        history.replaceState(null, "", originalLocation);
    }
});
