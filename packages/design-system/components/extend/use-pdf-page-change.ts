"use client";

import { useEffect, useEffectEvent, useRef } from "react";

/** Notify consumers once per visible PDF page, including the first page of a replacement document. */
export const usePdfPageChange = (
    documentId: string | null,
    page: number,
    onChange?: (page: number) => void,
): void => {
    const notify = useEffectEvent((currentPage: number) =>
        onChange?.(currentPage),
    );
    const listening = Boolean(onChange);
    const lastPage = useRef<{ documentId: string; page: number } | null>(null);

    useEffect(() => {
        if (!documentId || page < 1 || !listening) {
            lastPage.current = null;
            return;
        }

        // Strict Mode can replay the effect while the same page is still visible.
        if (
            lastPage.current?.documentId === documentId &&
            lastPage.current.page === page
        )
            return;

        lastPage.current = { documentId, page };
        notify(page);
    }, [documentId, listening, page]);
};
