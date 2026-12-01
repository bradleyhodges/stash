export type DocumentSplitPageId = `page-${number}`;

export interface DocumentSplit {
    id: string;
    title: string;
    pages: DocumentSplitPageId[];
}

export type PageId = DocumentSplitPageId;

export const INITIAL_SPLITS: DocumentSplit[] = [
    {
        id: "split-1",
        title: "Abstract and intro",
        pages: ["page-1", "page-2", "page-3"],
    },
    {
        id: "split-2",
        title: "Model architecture",
        pages: ["page-4", "page-5", "page-6", "page-7"],
    },
    {
        id: "split-3",
        title: "Training and results",
        pages: ["page-8", "page-9", "page-10"],
    },
];

/** Divide source pages into three ordered groups while retaining typed page identities. */
export const createInitialSplits = (pageCount: number): DocumentSplit[] => {
    if (pageCount <= 0) return INITIAL_SPLITS;
    const pages = Array.from(
        { length: pageCount },
        (_, index): PageId => `page-${index + 1}`,
    );
    const chunkSize = Math.max(1, Math.ceil(pageCount / 3));

    return Array.from(
        { length: Math.ceil(pageCount / chunkSize) },
        (_, index) => {
            const startIndex = index * chunkSize;
            const groupPages = pages.slice(startIndex, startIndex + chunkSize);
            const firstPage = getPageNumber(groupPages[0]);
            const lastPage = getPageNumber(groupPages[groupPages.length - 1]);

            return {
                id: `split-${index + 1}`,
                title:
                    firstPage === lastPage
                        ? `Page ${firstPage}`
                        : `Pages ${firstPage}-${lastPage}`,
                pages: groupPages,
            };
        },
    );
};

/** Merge a removed split's pages into its nearest remaining neighbor in document order. */
export const removeDocumentSplit = (
    splits: DocumentSplit[],
    id: string,
): DocumentSplit[] => {
    const index = splits.findIndex((split) => split.id === id);
    if (index < 0 || splits.length < 2) return splits;

    const neighbor = index > 0 ? index - 1 : index + 1;
    return splits.flatMap((split, splitIndex) => {
        if (splitIndex === index) return [];
        if (splitIndex !== neighbor) return [split];
        const pages =
            index > neighbor
                ? [...split.pages, ...splits[index].pages]
                : [...splits[index].pages, ...split.pages];

        return [{ ...split, pages }];
    });
};

/** Preview group transfers and resolve the final drop against the drag-start order. */
export const moveDocumentSplitPage = (
    splits: DocumentSplit[],
    pageId: PageId,
    overId: string,
    finalize: boolean,
    initialSplits: DocumentSplit[] = splits,
): DocumentSplit[] => {
    if (pageId === overId) return splits;

    // Hover previews may already have inserted the page and shifted the target index.
    const groups = finalize ? initialSplits : splits;
    const source = groups.find((split) => split.pages.includes(pageId));
    const target = groups.find(
        (split) =>
            split.id === overId || split.pages.some((page) => page === overId),
    );
    if (!source || !target) return splits;

    const targetPages: readonly string[] = target.pages;
    const overIndex = targetPages.indexOf(overId);
    if (source === target && (!finalize || overIndex < 0)) return groups;

    // Hover may move a page between groups. Within a group, the drop chooses its final slot.
    const insertIndex = overIndex < 0 ? target.pages.length : overIndex;
    return groups.map((split) => {
        if (split !== source && split !== target) return split;
        const pages = split.pages.filter((page) => page !== pageId);
        if (split === target) pages.splice(insertIndex, 0, pageId);

        return { ...split, pages };
    });
};

export function getPageNumber(pageId: PageId) {
    return Number(pageId.replace("page-", ""));
}
