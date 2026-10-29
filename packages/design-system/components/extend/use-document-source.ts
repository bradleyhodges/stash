"use client";

import { useMemo, useSyncExternalStore } from "react";

import { createDocumentSource } from "./document-source";

/** Loads a document without imposing a query-provider dependency on consumers. */
export function useDocumentSource(url: string | undefined) {
    const source = useMemo(() => createDocumentSource(url), [url]);

    return useSyncExternalStore(
        source.subscribe,
        source.getSnapshot,
        source.getServerSnapshot,
    );
}

/** Creates a stable File for the importer while its binary source is current. */
export function useDocumentFile(
    url: string | undefined,
    name: string,
    fallbackType: string,
) {
    const snapshot = useDocumentSource(url);
    const file = useMemo(
        () =>
            snapshot.data
                ? new File([snapshot.data.bytes], name, {
                      type: snapshot.data.contentType || fallbackType,
                  })
                : null,
        [snapshot.data, name, fallbackType],
    );

    return {
        file,
        error: snapshot.error,
        isLoading: snapshot.status === "loading",
    };
}
