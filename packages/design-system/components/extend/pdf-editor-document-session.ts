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

/** Save a document copy only after its annotation changes have been committed. */
export const savePdfEditorDocumentCopy = async (
    exportScope: { saveAsCopy(): { toPromise(): Promise<ArrayBuffer> } } | null,
    annotations: {
        getState(): { hasPendingChanges: boolean };
        commit(): { toPromise(): Promise<boolean> };
    } | null,
): Promise<ArrayBuffer> => {
    if (!exportScope) throw new Error("The document is not ready.");

    if (annotations?.getState().hasPendingChanges) {
        const committed = await annotations.commit().toPromise();

        // A commit can report success while another commit still holds the SDK lock.
        if (!committed || annotations.getState().hasPendingChanges)
            throw new Error("Pending annotations could not be saved.");
    }

    return exportScope.saveAsCopy().toPromise();
};
