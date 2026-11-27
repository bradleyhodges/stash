"use client";

import { useEffect, useRef, useState } from "react";

interface RecordTarget {
    id: string;
}

/** Follow a record hash after loading, checking each collection page at most once per navigation. */
export const useLinkedRecord = ({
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
}): boolean => {
    const [target, setTarget] = useState<RecordTarget | null>(null);
    const [result, setResult] = useState<{
        target: RecordTarget;
        element: HTMLElement | null;
        duration?: number;
    } | null>(null);
    const visitedPages = useRef(new Set<number>());

    useEffect(() => {
        const readHash = () => {
            visitedPages.current.clear();
            setResult(null);
            try {
                const id = decodeURIComponent(window.location.hash.slice(1));
                setTarget(id.startsWith(`${prefix}-`) ? { id } : null);
            } catch {
                setTarget(null);
            }
        };
        readHash();
        window.addEventListener("hashchange", readHash);

        return () => window.removeEventListener("hashchange", readHash);
    }, [prefix]);

    useEffect(() => {
        if (
            !target?.id.startsWith(`${prefix}-`) ||
            result?.target === target ||
            !ready ||
            !pagination
        )
            return;
        const element = document.getElementById(target.id);
        if (!element) {
            const visited = visitedPages.current;
            if (visited.has(pagination.page)) return;
            visited.add(pagination.page);

            // A new hash can point backwards when the collection is already on a later page.
            const next = pagination.hasMore ? pagination.page + 1 : 1;
            if (!visited.has(next)) {
                onPage(next);

                return;
            }
        }

        setResult({ target, element, duration: highlightDurationMs });
    }, [
        prefix,
        target,
        result,
        ready,
        pagination,
        onPage,
        highlightDurationMs,
    ]);

    useEffect(() => {
        if (!result?.element) return;
        const { element, duration } = result;

        // A client navigation can mount the target after the browser's native hash scroll.
        element.setAttribute("data-linked-record", "");
        element.scrollIntoView({ block: "center" });
        element.focus({ preventScroll: true });

        const clearHighlight = () => {
            element.removeAttribute("data-linked-record");
            element.style.removeProperty("--linked-record-highlight-duration");
        };
        if (duration === undefined) return clearHighlight;

        element.style.setProperty(
            "--linked-record-highlight-duration",
            `${duration}ms`,
        );
        const timer = window.setTimeout(clearHighlight, duration);

        return () => {
            window.clearTimeout(timer);
            clearHighlight();
        };
    }, [result]);

    return (
        result !== null && result.target === target && result.element === null
    );
};
