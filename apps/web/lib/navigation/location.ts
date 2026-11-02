"use client";

import { useSyncExternalStore } from "react";

const locationChange = "stash:locationchange";
export const beforeLocationChange = "stash:beforelocationchange";

/** Read a stable snapshot without exposing the browser origin to consumers. */
export function getLocation(): string {
    if (typeof window === "undefined") return "";

    return (
        window.location.pathname + window.location.search + window.location.hash
    );
}

/** Observe browser traversal, anchor navigation and synchronous app URL updates. */
export function subscribeLocation(listener: () => void): () => void {
    window.addEventListener("popstate", listener);
    window.addEventListener("hashchange", listener);
    window.addEventListener(locationChange, listener);

    return () => {
        window.removeEventListener("popstate", listener);
        window.removeEventListener("hashchange", listener);
        window.removeEventListener(locationChange, listener);
    };
}

/** Change a same-origin URL without a server navigation or native anchor scroll. */
export function writeLocation(
    href: string,
    mode: "push" | "replace" = "push",
): void {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) {
        throw new Error("Local navigation requires a same-origin URL.");
    }
    const next = url.pathname + url.search + url.hash;
    if (next === getLocation()) return;
    if (
        !window.dispatchEvent(
            new CustomEvent(beforeLocationChange, {
                cancelable: true,
                detail: url.href,
            }),
        )
    )
        return;

    const state = { ...window.history.state };
    // Next copies these markers back itself. Passing them bypasses its native
    // history integration and leaves usePathname/useSearchParams out of sync.
    delete state.__NA;
    delete state._N;
    if (mode === "replace") window.history.replaceState(state, "", next);
    else window.history.pushState(state, "", next);
    window.dispatchEvent(new Event(locationChange));
}

const getServerLocation = () => "";

/** Subscribe after hydration so server markup never depends on a client hash. */
export function useLocation(): string {
    return useSyncExternalStore(
        subscribeLocation,
        getLocation,
        getServerLocation,
    );
}
