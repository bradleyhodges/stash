import type { PdfDocumentObject, PdfEngine } from "@embedpdf/models";

// The worker and its WebAssembly binary must use the same PDFium release.
const PDFIUM_VERSION = "2.15.1";
const PDFIUM_WASM_URL = `https://cdn.jsdelivr.net/npm/@embedpdf/pdfium@${PDFIUM_VERSION}/dist/pdfium.wasm`;

let sharedEnginePromise: Promise<PdfEngine> | null = null;
const pdfDocumentCache = new Map<string, Promise<PdfDocumentObject>>();
const thumbnailUrlCache = new Map<string, Promise<string | null>>();
const MAX_THUMBNAIL_CACHE_ENTRIES = 128;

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

export function loadSharedPdfEngine() {
    sharedEnginePromise ??= import(
        "@embedpdf/engines/pdfium-worker-engine"
    ).then(({ createPdfiumEngine }) => createPdfiumEngine(PDFIUM_WASM_URL, {}));

    return sharedEnginePromise;
}

export async function loadPdfDocument(url: string) {
    let documentPromise = pdfDocumentCache.get(url);

    if (!documentPromise) {
        documentPromise = loadSharedPdfEngine().then((engine) =>
            engine
                .openDocumentUrl(
                    { id: url, url },
                    { mode: url.startsWith("blob:") ? "full-fetch" : "auto" },
                )
                .toPromise(),
        );
        pdfDocumentCache.set(url, documentPromise);
    }

    return documentPromise;
}

export async function getPdfPageCount(url: string) {
    return (await loadPdfDocument(url)).pageCount;
}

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
        thumbnailPromise = (async () => {
            const [engine, document] = await Promise.all([
                loadSharedPdfEngine(),
                loadPdfDocument(url),
            ]);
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
        })();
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
