export type DocumentSourceSnapshot =
    | { status: "idle" | "loading"; data: null; error: null }
    | {
          status: "ready";
          data: { bytes: ArrayBuffer; contentType: string };
          error: null;
      }
    | { status: "error"; data: null; error: Error };

/** Owns a binary document request for the lifetime of its React subscribers. */
export function createDocumentSource(url: string | undefined) {
    const initialSnapshot: DocumentSourceSnapshot = {
        status: url ? "loading" : "idle",
        data: null,
        error: null,
    };
    let snapshot: DocumentSourceSnapshot = initialSnapshot;
    let controller: AbortController | null = null;
    const listeners = new Set<() => void>();
    const publish = (next: DocumentSourceSnapshot) => {
        snapshot = next;
        for (const listener of listeners) listener();
    };
    const load = async (request: AbortController) => {
        if (!url) return;
        try {
            const response = await fetch(url, { signal: request.signal });
            if (!response.ok)
                throw new Error(
                    `Failed to fetch document (${response.status})`,
                );
            const bytes = await response.arrayBuffer();
            if (controller !== request || request.signal.aborted) return;
            publish({
                status: "ready",
                data: {
                    bytes,
                    contentType: response.headers.get("content-type") ?? "",
                },
                error: null,
            });
        } catch (error) {
            if (controller !== request || request.signal.aborted) return;
            publish({
                status: "error",
                data: null,
                error:
                    error instanceof Error
                        ? error
                        : new Error("The document could not be loaded."),
            });
        }
    };

    return {
        getSnapshot: (): DocumentSourceSnapshot => snapshot,
        getServerSnapshot: (): DocumentSourceSnapshot => initialSnapshot,
        subscribe(listener: () => void) {
            listeners.add(listener);
            if (url && !controller && snapshot.status === "loading") {
                controller = new AbortController();
                void load(controller);
            }

            return () => {
                listeners.delete(listener);
                if (listeners.size === 0) {
                    controller?.abort();
                    controller = null;
                }
            };
        },
    };
}
