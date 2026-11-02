interface Waitable<T> {
    wait(onSuccess: (value: T) => void, onError: () => void): void;
}
interface PdfDocumentLoadManager {
    getOpenDocuments(): { id: string }[];
    openDocumentUrl(options: {
        url: string;
        mode: "full-fetch" | "auto";
    }): Waitable<{
        documentId: string;
        task: Waitable<{ pageCount: number }>;
    }>;
    closeDocument(id: string): Waitable<void>;
}

/** Owns one PDF source load and rejects completions after its viewer session ends. */
export function startPdfViewerDocumentLoad({
    documentManager,
    pdfFile,
    onLoaded,
    onOpened,
    onError,
}: {
    documentManager: PdfDocumentLoadManager;
    pdfFile: string;
    onLoaded: (pageCount: number) => void;
    onOpened?: (documentId: string) => void;
    onError: () => void;
}): () => void {
    let cancelled = false;
    let ownedDocumentId: string | null = null;
    const closeOwnedDocument = () => {
        if (!ownedDocumentId) return;
        documentManager.closeDocument(ownedDocumentId).wait(
            () => undefined,
            () => undefined,
        );
    };
    const previousDocumentIds = documentManager
        .getOpenDocuments()
        .map((openDocument) => openDocument.id);
    const handleOpenError = () => {
        if (!cancelled) onError();
    };
    documentManager
        .openDocumentUrl({
            url: pdfFile,
            mode: pdfFile.startsWith("blob:") ? "full-fetch" : "auto",
        })
        .wait((response) => {
            ownedDocumentId = response.documentId;
            if (cancelled) {
                closeOwnedDocument();

                return;
            }
            onOpened?.(response.documentId);
            response.task.wait((openedDocument) => {
                if (cancelled) {
                    closeOwnedDocument();

                    return;
                }
                onLoaded(openedDocument.pageCount);
                previousDocumentIds.forEach((documentIdToClose) => {
                    documentManager.closeDocument(documentIdToClose).wait(
                        () => undefined,
                        () => undefined,
                    );
                });
            }, handleOpenError);
        }, handleOpenError);

    return () => {
        cancelled = true;
        closeOwnedDocument();
    };
}
