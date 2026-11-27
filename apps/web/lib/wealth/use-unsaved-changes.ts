"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

import {
    beforeLocationChange,
    subscribeLocation,
} from "../navigation/location";

type DirtyCheck = () => boolean;
type SamePageGuard = (destination: URL, current: URL) => boolean;
interface NavigationBlocker {
    isBlocked: DirtyCheck;
    onBlocked: () => void;
}
const samePageGuards = new Set<SamePageGuard>();
const navigationBlockers = new Set<NavigationBlocker>();
type NavigationEvent = Event & {
    destination: { url: string; sameDocument: boolean };
    navigationType: string;
    downloadRequest?: string | null;
};

const warning = "You have unsaved changes. Leave this page and discard them?";
const participants = new Set<DirtyCheck>();
let detach: (() => void) | undefined;
let refresh: (() => void) | undefined;

function hasChanges() {
    return Array.from(participants).some((check) => check());
}

function navigationBlocker() {
    return [...navigationBlockers].find((blocker) => blocker.isBlocked());
}

function samePage(destination: URL, current = new URL(location.href)) {
    return (
        destination.origin === current.origin &&
        destination.pathname === current.pathname &&
        destination.search === current.search
    );
}

function allowSamePage(destination: URL, current = new URL(location.href)) {
    return (
        destination.hash === current.hash ||
        [...samePageGuards].every((guard) => guard(destination, current))
    );
}

/** One listener set owns confirmation; nested dialogs never add history entries. */
function listen() {
    const navigation = (window as Window & { navigation?: EventTarget })
        .navigation;
    let approvedUrl: string | null = null;
    let approvedUnload = false;
    let currentUrl = location.href;
    let currentState: unknown = history.state;

    const clearApproval = () => {
        approvedUrl = null;
        approvedUnload = false;
    };
    const blockNavigation = (notify = true) => {
        const blocker = navigationBlocker();
        if (!blocker) return false;
        clearApproval();
        if (notify) blocker.onBlocked();

        return true;
    };
    const unload = (event: BeforeUnloadEvent) => {
        const blocked = blockNavigation(false);
        if (!blocked && !hasChanges()) return;
        if (!blocked && approvedUnload) {
            approvedUnload = false;

            return;
        }
        event.preventDefault();
        event.returnValue = "";
    };
    const sync = () => {
        if (navigationBlocker() || !hasChanges()) clearApproval();
    };
    const rememberLocation = (event?: Event) => {
        if (event?.type === "popstate") return;
        currentUrl = location.href;
        currentState = history.state;
    };
    const interaction = () => {
        clearApproval();
        sync();
    };
    /** Resolve an explicit document departure before a link navigates or a form sends its body. */
    const guardDeparture = (event: Event, destination: URL) => {
        if (!/^https?:$/.test(destination.protocol)) return;
        if (blockNavigation()) {
            event.preventDefault();
            event.stopImmediatePropagation();

            return;
        }
        if (event.type === "click" && samePage(destination)) {
            if (!allowSamePage(destination)) {
                event.preventDefault();
                event.stopImmediatePropagation();
            } else approvedUrl = destination.href;

            return;
        }
        rememberLocation();
        if (!hasChanges()) return;
        if (!window.confirm(warning)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            clearApproval();
        } else {
            // Match the resulting native or client-side navigation to this single approval.
            approvedUrl = destination.href;
            approvedUnload = !navigation;
            if (!navigation) {
                queueMicrotask(() => {
                    // A cancelled default action must not approve a later document exit.
                    if (event.defaultPrevented) approvedUnload = false;
                });
            }
        }
    };

    const click = (event: MouseEvent) => {
        if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
        )
            return;
        const anchor =
            event.target instanceof Element
                ? event.target.closest<HTMLAnchorElement>("a[href]")
                : null;
        if (
            !anchor ||
            anchor.hasAttribute("download") ||
            (anchor.target && anchor.target !== "_self")
        )
            return;
        const destination = new URL(anchor.href, location.href);

        // The skip link moves focus inside the current document, including during a save.
        if (
            anchor.hasAttribute("data-skip-to-main") &&
            destination.origin === location.origin &&
            destination.pathname === location.pathname &&
            destination.hash === "#main-content"
        ) {
            const main = document.getElementById("main-content");
            if (
                main?.matches("main[tabindex]") &&
                !main.closest("[hidden], [inert]")
            )
                return;
        }

        guardDeparture(event, destination);
    };

    const submit = (event: SubmitEvent) => {
        const form = event.target;
        if (
            event.defaultPrevented ||
            !(form instanceof HTMLFormElement) ||
            !form.hasAttribute("data-document-navigation")
        )
            return;
        guardDeparture(event, new URL(form.action, location.href));
    };
    const navigate = (raw: Event) => {
        const event = raw as NavigationEvent;
        if (event.defaultPrevented || event.downloadRequest != null) return;
        if (blockNavigation(event.cancelable)) {
            if (event.cancelable) event.preventDefault();

            return;
        }
        const destination = new URL(event.destination.url, location.href);
        if (
            event.destination.sameDocument &&
            event.navigationType !== "reload" &&
            samePage(destination)
        ) {
            if (approvedUrl !== destination.href && !allowSamePage(destination))
                event.preventDefault();
            approvedUrl = null;

            return;
        }
        if (!hasChanges()) {
            clearApproval();

            return;
        }
        const approved = approvedUrl === destination.href;
        approvedUrl = null;
        if (!event.cancelable) {
            // Cross-document traversal is guarded by the browser's beforeunload UI.
            approvedUnload = approved && !event.destination.sameDocument;

            return;
        }
        if (!approved && !window.confirm(warning)) {
            event.preventDefault();
            clearApproval();

            return;
        }
        approvedUnload = !event.destination.sameDocument;
    };
    const settled = () => {
        clearApproval();
        rememberLocation();
        sync();
    };
    const pop = (event: PopStateEvent) => {
        if (blockNavigation()) {
            event.stopImmediatePropagation();
            history.pushState(currentState, "", currentUrl);

            return;
        }
        if (samePage(new URL(location.href), new URL(currentUrl))) {
            if (!allowSamePage(new URL(location.href), new URL(currentUrl))) {
                event.stopImmediatePropagation();
                history.pushState(currentState, "", currentUrl);
                clearApproval();
            } else settled();

            return;
        }
        if (!hasChanges()) {
            settled();

            return;
        }
        if (window.confirm(warning)) {
            settled();

            return;
        }
        event.stopImmediatePropagation();
        // Legacy popstate cannot be canceled. Restore synchronously before the router
        // sees it, retaining its state; no back/forward timers can race a later exit.
        history.pushState(currentState, "", currentUrl);
        clearApproval();
    };
    const local = (event: Event) => {
        if (blockNavigation()) {
            event.preventDefault();

            return;
        }
        const destination = new URL((event as CustomEvent<string>).detail);
        if (!samePage(destination)) return;
        if (!allowSamePage(destination)) event.preventDefault();
        else approvedUrl = destination.href;
    };

    // Calendar and hidden field updates may emit no input event or parent render.
    // Keep the listener active and evaluate live values when the exit occurs.
    window.addEventListener("beforeunload", unload);
    window.addEventListener(beforeLocationChange, local);
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit, true);
    for (const type of ["input", "change", "pointerdown", "keydown"]) {
        document.addEventListener(type, interaction, true);
    }
    const unsubscribeLocation = subscribeLocation(rememberLocation);
    if (navigation) {
        navigation.addEventListener("navigate", navigate);
        navigation.addEventListener("navigatesuccess", settled);
        navigation.addEventListener("navigateerror", settled);
    } else window.addEventListener("popstate", pop, true);
    refresh = sync;
    sync();

    return () => {
        document.removeEventListener("click", click, true);
        document.removeEventListener("submit", submit, true);
        for (const type of ["input", "change", "pointerdown", "keydown"]) {
            document.removeEventListener(type, interaction, true);
        }
        unsubscribeLocation();
        window.removeEventListener("beforeunload", unload);
        window.removeEventListener(beforeLocationChange, local);
        navigation?.removeEventListener("navigate", navigate);
        navigation?.removeEventListener("navigatesuccess", settled);
        navigation?.removeEventListener("navigateerror", settled);
        window.removeEventListener("popstate", pop, true);
        refresh = undefined;
    };
}

/** Evaluate live values at navigation time, so uncontrolled and nested drafts participate. */
export function useUnsavedChanges(
    isDirty: DirtyCheck,
    active = true,
    samePageGuard?: SamePageGuard,
    blocker?: NavigationBlocker,
) {
    const check = useRef(isDirty);
    const guard = useRef(samePageGuard);
    const blocking = useRef(blocker);
    useLayoutEffect(() => {
        check.current = isDirty;
        guard.current = samePageGuard;
        blocking.current = blocker;
    }, [isDirty, samePageGuard, blocker]);
    useEffect(() => {
        if (!active) return;
        const participant = () => check.current();
        const samePageParticipant: SamePageGuard = (destination, current) =>
            !check.current() || (guard.current?.(destination, current) ?? true);
        const navigationParticipant: NavigationBlocker = {
            isBlocked: () => blocking.current?.isBlocked() ?? false,
            onBlocked: () => blocking.current?.onBlocked(),
        };
        participants.add(participant);
        samePageGuards.add(samePageParticipant);
        navigationBlockers.add(navigationParticipant);
        if (!detach) detach = listen();
        refresh?.();

        return () => {
            participants.delete(participant);
            samePageGuards.delete(samePageParticipant);
            navigationBlockers.delete(navigationParticipant);
            if (!participants.size) {
                detach?.();
                detach = undefined;
            } else refresh?.();
        };
    }, [active]);
    useEffect(() => {
        refresh?.();
    });
}
