/** Applies ordered changes to one mutable native PDF and publishes the saved bytes only to its owning editor. */
export const mutatePdfPages = async <T>({
    isCurrent,
    pages,
    commit,
    mutate,
    save,
    replace,
}: {
    isCurrent: () => boolean;
    pages: readonly T[];
    commit?: () => Promise<unknown>;
    mutate: (page: T) => Promise<unknown>;
    save: () => Promise<ArrayBuffer>;
    replace: (buffer: ArrayBuffer) => void;
}): Promise<void> => {
    if (!isCurrent()) return;
    try {
        if (commit) await commit();
        // Each mutation changes the same native document. Page deletions additionally depend on descending indices.
        for (const page of pages) {
            if (!isCurrent()) return;
            // react-doctor-disable-next-line async-await-in-loop
            await mutate(page);
        }
        if (!isCurrent()) return;
        const buffer = await save();
        if (isCurrent()) replace(buffer);
    } catch (error) {
        // A closed document can reject an already submitted native operation.
        if (isCurrent()) throw error;
    }
};
