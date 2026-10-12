"use client";

import { useEffect, useRef } from "react";

type DirtyCheck = () => boolean;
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

function samePage(destination: URL, current = new URL(location.href)) {
    return (
        destination.origin === current.origin &&
        destination.pathname === current.pathname &&
        destination.search === current.search
    );
}

/** One listener set owns confirmation; nested dialogs never add history entries. */
function listen() {
    const navigation = (window as Window & { navigation?: EventTarget })
        .navigation;
    let approvedUrl: string | null = null;
    let approvedUnload = false;
    let unloadAttached = false;
    let currentUrl = location.href;
    let currentState: unknown = history.state;

    const clearApproval = () => {
        approvedUrl = null;
        approvedUnload = false;
    };
    const unload = (event: BeforeUnloadEvent) => {
        if (!hasChanges()) return;
        if (approvedUnload) {
            approvedUnload = false;
            return;
        }
        event.preventDefault();
        event.returnValue = "";
    };
    const sync = () => {
        const dirty = hasChanges();
        if (dirty !== unloadAttached) {
            if (dirty) window.addEventListener("beforeunload", unload);
            else window.removeEventListener("beforeunload", unload);
            unloadAttached = dirty;
        }
        if (!dirty) clearApproval();
    };
    const rememberLocation = () => {
        currentUrl = location.href;
        currentState = history.state;
    };
    const interaction = () => {
        clearApproval();
        sync();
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
        if (!/^https?:$/.test(destination.protocol) || samePage(destination))
            return;
        rememberLocation();
        if (!hasChanges()) return;
        if (!window.confirm(warning)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            clearApproval();
        } else {
            // Next handles links after capture. Match its eventual navigation once.
            approvedUrl = destination.href;
            approvedUnload = !navigation;
            if (!navigation) {
                queueMicrotask(() => {
                    // A client router consumed this click; a later document exit is new.
                    if (event.defaultPrevented) approvedUnload = false;
                });
            }
        }
    };
    const navigate = (raw: Event) => {
        const event = raw as NavigationEvent;
        if (event.defaultPrevented || event.downloadRequest != null) return;
        const destination = new URL(event.destination.url, location.href);
        if (event.navigationType !== "reload" && samePage(destination)) return;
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
        if (
            samePage(new URL(location.href), new URL(currentUrl)) ||
            !hasChanges()
        ) {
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

    document.addEventListener("click", click, true);
    for (const type of ["input", "change", "pointerdown", "keydown"]) {
        document.addEventListener(type, interaction, true);
    }
    window.addEventListener("hashchange", rememberLocation);
    if (navigation) {
        navigation.addEventListener("navigate", navigate);
        navigation.addEventListener("navigatesuccess", settled);
        navigation.addEventListener("navigateerror", settled);
    } else window.addEventListener("popstate", pop, true);
    refresh = sync;
    sync();
    return () => {
        document.removeEventListener("click", click, true);
        for (const type of ["input", "change", "pointerdown", "keydown"]) {
            document.removeEventListener(type, interaction, true);
        }
        window.removeEventListener("hashchange", rememberLocation);
        window.removeEventListener("beforeunload", unload);
        navigation?.removeEventListener("navigate", navigate);
        navigation?.removeEventListener("navigatesuccess", settled);
        navigation?.removeEventListener("navigateerror", settled);
        window.removeEventListener("popstate", pop, true);
        refresh = undefined;
    };
}

/** Evaluate live values at navigation time, so uncontrolled and nested drafts participate. */
export function useUnsavedChanges(isDirty: DirtyCheck, active = true) {
    const check = useRef(isDirty);
    check.current = isDirty;
    useEffect(() => {
        if (!active) return;
        const participant = () => check.current();
        participants.add(participant);
        if (!detach) detach = listen();
        refresh?.();
        return () => {
            participants.delete(participant);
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
