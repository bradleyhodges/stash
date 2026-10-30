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

export function getPageNumber(pageId: PageId) {
    return Number(pageId.replace("page-", ""));
}
