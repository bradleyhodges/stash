"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { getLocation, useLocation, writeLocation } from "./location";

const owners = new Map<string, symbol>();

function matches(location: string, target: string) {
    const current = new URL(location, "https://local.invalid");
    const expected = new URL(target, "https://local.invalid");

    return (
        current.pathname === expected.pathname &&
        [...expected.searchParams].every(
            ([key, value]) => current.searchParams.get(key) === value,
        )
    );
}

/** Keep locally opened dialogs in history without replacing their collection tree. */
export function useDialogUrl({
    url,
    returnUrl,
    onOpen,
    onClose,
}: {
    url?: string | false;
    returnUrl?: string;
    onOpen: () => void;
    onClose: () => void;
}) {
    const location = useLocation();
    const active = useRef(false);
    const [owner] = useState(() => Symbol());
    const origin = useRef<string | null>(null);
    const callbacks = useRef({ onOpen, onClose });
    useLayoutEffect(() => {
        callbacks.current = { onOpen, onClose };
    }, [onOpen, onClose]);

    useEffect(
        () => () => {
            if (url && owners.get(url) === owner) owners.delete(url);
        },
        [url, owner],
    );

    useEffect(() => {
        if (!url || !location) return;
        const selected = matches(location, url);
        if (selected) {
            const claimed = owners.get(url);
            if (claimed && claimed !== owner) return;
            owners.set(url, owner);
        }
        if (selected === active.current) return;
        active.current = selected;
        if (selected) callbacks.current.onOpen();
        else callbacks.current.onClose();
    }, [location, url, owner]);

    return {
        open() {
            if (!url) return;
            owners.set(url, owner);
            active.current = true;
            if (matches(getLocation(), url)) return;
            origin.current = getLocation();
            const destination = new URL(url, window.location.href);
            if (!destination.hash) destination.hash = window.location.hash;
            writeLocation(
                destination.pathname + destination.search + destination.hash,
            );
        },
        close() {
            if (!url) return;
            active.current = false;
            if (!matches(getLocation(), url)) return;
            if (origin.current) history.back();
            else if (returnUrl) writeLocation(returnUrl, "replace");
        },
    };
}
