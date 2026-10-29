"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Follow a record hash after async loading, seeking later collection pages only when needed. */
export function useLinkedRecord({
    prefix,
    pagination,
    ready,
    onPage,
    highlightDurationMs,
}: {
    prefix: string;
    pagination: { page: number; hasMore: boolean } | undefined;
    ready: boolean;
    onPage: (page: number) => void;
    /** Omit to retain the highlight until the next navigation. */
    highlightDurationMs?: number;
}) {
    const [target, setTarget] = useState<{ id: string } | null>(null);
    const [missing, setMissing] = useState(false);
    const completed = useRef("");
    const highlight = useRef<{
        element: HTMLElement;
        timeout?: number;
    } | null>(null);
    const clearHighlight = useCallback(() => {
        if (!highlight.current) return;
        const { element, timeout } = highlight.current;
        window.clearTimeout(timeout);
        element.removeAttribute("data-linked-record");
        element.style.removeProperty("--linked-record-highlight-duration");
        highlight.current = null;
    }, []);

    useEffect(() => {
        const readHash = () => {
            clearHighlight();
            completed.current = "";
            setMissing(false);
            try {
                const id = decodeURIComponent(window.location.hash.slice(1));
                setTarget(id.startsWith(`${prefix}-`) ? { id } : null);
            } catch {
                setTarget(null);
            }
        };
        readHash();
        window.addEventListener("hashchange", readHash);

        return () => {
            window.removeEventListener("hashchange", readHash);
            clearHighlight();
        };
    }, [prefix, clearHighlight]);

    useEffect(() => {
        if (!target || completed.current === target.id || !ready || !pagination)
            return;
        const element = document.getElementById(target.id);
        if (element) {
            completed.current = target.id;
            // Client navigation can mount the destination after the native hash
            // scroll, so :target alone does not reliably highlight it.
            element.setAttribute("data-linked-record", "");
            highlight.current = { element };
            if (highlightDurationMs !== undefined) {
                element.style.setProperty(
                    "--linked-record-highlight-duration",
                    `${highlightDurationMs}ms`,
                );
                highlight.current.timeout = window.setTimeout(
                    clearHighlight,
                    highlightDurationMs,
                );
            }
            element.scrollIntoView({ block: "center" });
            element.focus({ preventScroll: true });
        } else if (pagination.hasMore) {
            onPage(pagination.page + 1);
        } else {
            completed.current = target.id;
            setMissing(true);
        }
    }, [
        target,
        ready,
        pagination,
        onPage,
        highlightDurationMs,
        clearHighlight,
    ]);

    return missing;
}
