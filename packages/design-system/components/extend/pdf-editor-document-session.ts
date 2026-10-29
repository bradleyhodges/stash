/** Owns the SDK document created by one editor source effect, including late opens. */
export function createPdfEditorDocumentSession(
    closeDocument: (id: string) => void,
) {
    let current = true;
    let documentId: string | null = null;
    const closed = new Set<string>();
    const close = (id: string) => {
        if (closed.has(id)) return;
        closed.add(id);
        closeDocument(id);
    };

    return {
        isCurrent: () => current,
        opened(id: string) {
            documentId = id;
            if (!current) close(id);

            return current;
        },
        dispose() {
            current = false;
            if (documentId) close(documentId);
        },
    };
}
