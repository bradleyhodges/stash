"use client";

import { useEffect, useRef, useState } from "react";

/** Follow a record hash after async loading, seeking later collection pages only when needed. */
export function useLinkedRecord({
    prefix,
    pagination,
    ready,
    onPage,
}: {
    prefix: string;
    pagination: { page: number; hasMore: boolean } | undefined;
    ready: boolean;
    onPage: (page: number) => void;
}) {
    const [target, setTarget] = useState("");
    const [missing, setMissing] = useState(false);
    const completed = useRef("");
    useEffect(() => {
        const readHash = () => {
            document
                .querySelector("[data-linked-record]")
                ?.removeAttribute("data-linked-record");
            completed.current = "";
            setMissing(false);
            try {
                const id = decodeURIComponent(window.location.hash.slice(1));
                setTarget(id.startsWith(`${prefix}-`) ? id : "");
            } catch {
                setTarget("");
            }
        };
        readHash();
        window.addEventListener("hashchange", readHash);
        return () => window.removeEventListener("hashchange", readHash);
    }, [prefix]);

    useEffect(() => {
        if (!target || completed.current === target || !ready || !pagination)
            return;
        const element = document.getElementById(target);
        if (element) {
            completed.current = target;
            // Client navigation can mount the destination after the native hash
            // scroll, so :target alone does not reliably highlight it.
            element.setAttribute("data-linked-record", "");
            element.scrollIntoView({ block: "center" });
            element.focus({ preventScroll: true });
        } else if (pagination.hasMore) {
            onPage(pagination.page + 1);
        } else {
            completed.current = target;
            setMissing(true);
        }
    }, [target, ready, pagination, onPage]);
    return missing;
}
