import type { PdfDocumentObject, PdfEngine } from "@embedpdf/models";

let nextMutationId = 0;
const pendingMutations = new WeakSet<() => boolean>();

/** Open a private native document from a snapshot without registering it in the editor. */
export const openPdfPageMutationCopy = (
    engine: Pick<PdfEngine, "openDocumentBuffer">,
    content: ArrayBuffer,
): Promise<PdfDocumentObject> =>
    engine
        .openDocumentBuffer({
            id: `page-mutation-${nextMutationId++}`,
            content,
        })
        .toPromise();

/** Apply ordered changes to a disposable copy and publish only a complete saved result. */
export const mutatePdfPages = async <Page, Copy>({
    isCurrent,
    pages,
    openCopy,
    closeCopy,
    mutate,
    save,
    replace,
}: {
    isCurrent: () => boolean;
    pages: readonly Page[];
    openCopy: () => Promise<Copy>;
    closeCopy: (copy: Copy) => Promise<unknown>;
    mutate: (copy: Copy, page: Page) => Promise<unknown>;
    save: (copy: Copy) => Promise<ArrayBuffer>;
    replace: (buffer: ArrayBuffer) => void;
}): Promise<void> => {
    if (!isCurrent()) return;
    if (pendingMutations.has(isCurrent))
        throw new Error("A page operation is already in progress.");

    pendingMutations.add(isCurrent);
    let published = false;
    try {
        const copy = await openCopy();
        let buffer: ArrayBuffer;
        try {
            // Page operations share the isolated copy and deletion depends on descending indices.
            for (const page of pages) {
                if (!isCurrent()) return;
                // react-doctor-disable-next-line async-await-in-loop
                await mutate(copy, page);
            }
            if (!isCurrent()) return;
            buffer = await save(copy);
        } finally {
            await closeCopy(copy);
        }

        if (isCurrent()) {
            replace(buffer);
            published = true;
        }
    } catch (error) {
        // A closed document can reject an already submitted native operation.
        if (isCurrent()) throw error;
    } finally {
        // The editor invalidates this owner when a published result replaces its source.
        if (!published) pendingMutations.delete(isCurrent);
    }
};
