import type { PdfDocumentObject, PdfEngine } from "@embedpdf/models";

// Resolve the worker's matching, lockfile-pinned binary as an application asset.
const PDFIUM_WASM_URL = new URL("@embedpdf/pdfium/pdfium.wasm", import.meta.url)
    .href;

let sharedEnginePromise: Promise<PdfEngine> | null = null;
const thumbnailUrlCache = new Map<string, Promise<string | null>>();
const MAX_THUMBNAIL_CACHE_ENTRIES = 128;
let nextPreviewId = 0;

function thumbnailDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
            typeof reader.result === "string"
                ? resolve(reader.result)
                : reject(new Error("The PDF thumbnail could not be read."));
        reader.onerror = () =>
            reject(
                reader.error ??
                    new Error("The PDF thumbnail could not be read."),
            );
        reader.readAsDataURL(blob);
    });
}

/** Share one worker and allow a failed initial module load to be retried. */
export const loadSharedPdfEngine = (): Promise<PdfEngine> => {
    if (!sharedEnginePromise) {
        const loading = import("@embedpdf/engines/pdfium-worker-engine").then(
            ({ createPdfiumEngine }) => createPdfiumEngine(PDFIUM_WASM_URL, {}),
        );
        sharedEnginePromise = loading;
        void loading.catch(() => {
            if (sharedEnginePromise === loading) sharedEnginePromise = null;
        });
    }

    return sharedEnginePromise;
};

/**
 * Own a temporary PDF document for one preview operation and release it on completion.
 *
 * @param url - The source document URL.
 * @param read - The operation to run while the native document is open.
 * @returns The operation result.
 */
const withPdfDocument = async <Result>(
    url: string,
    read: (engine: PdfEngine, document: PdfDocumentObject) => Promise<Result>,
): Promise<Result> => {
    const engine = await loadSharedPdfEngine();
    const document = await engine
        .openDocumentUrl(
            { id: `thumbnail-preview-${nextPreviewId++}`, url },
            { mode: url.startsWith("blob:") ? "full-fetch" : "auto" },
        )
        .toPromise();
    try {
        return await read(engine, document);
    } finally {
        await engine.closeDocument(document).toPromise();
    }
};

/** Get the page count without retaining the document in the worker. */
export const getPdfPageCount = (url: string): Promise<number> =>
    withPdfDocument(url, async (_engine, document) => document.pageCount);

export function renderPdfThumbnailUrl({
    dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1,
    pageIndex,
    url,
    width,
}: {
    dpr?: number;
    pageIndex: number;
    url: string;
    width: number;
}) {
    const cacheKey = `${url}#${pageIndex}@${width}x${dpr}`;
    let thumbnailPromise = thumbnailUrlCache.get(cacheKey);

    if (!thumbnailPromise) {
        thumbnailPromise = withPdfDocument(url, async (engine, document) => {
            const page = document.pages[pageIndex];

            if (!page) return null;

            const blob = await engine
                .renderThumbnail(document, page, {
                    dpr,
                    imageType: "image/png",
                    scaleFactor: width / page.size.width,
                    withAnnotations: true,
                })
                .toPromise();

            // A data URL remains valid after cache eviction and pins no Blob resource.
            return thumbnailDataUrl(blob);
        });
        thumbnailUrlCache.set(cacheKey, thumbnailPromise);
        if (thumbnailUrlCache.size > MAX_THUMBNAIL_CACHE_ENTRIES) {
            const oldestKey = thumbnailUrlCache.keys().next().value;
            if (oldestKey !== undefined) thumbnailUrlCache.delete(oldestKey);
        }
        void thumbnailPromise.catch(() => {
            if (thumbnailUrlCache.get(cacheKey) === thumbnailPromise)
                thumbnailUrlCache.delete(cacheKey);
        });
    }

    return thumbnailPromise;
}
