import "server-only";

import sharp from "sharp";

import {
    PROPERTY_PHOTO_MAX_BYTES,
    PROPERTY_PHOTO_TYPES,
} from "./property-cover";
import { WealthAccessError } from "./security";

/** Bound bytes and elapsed read time, including stalled uploads and disconnected clients. */
export async function readPropertyPhoto(request: Request) {
    const type = request.headers
        .get("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase();
    if (!type || !PROPERTY_PHOTO_TYPES.includes(type))
        throw new WealthAccessError("Choose a JPEG, PNG or WebP photo", 415);
    if (
        Number(request.headers.get("content-length")) > PROPERTY_PHOTO_MAX_BYTES
    )
        throw new WealthAccessError("Choose a photo smaller than 4 MB", 413);
    const reader = request.body?.getReader();
    if (!reader) throw new WealthAccessError("Choose a photo");
    const chunks: Uint8Array[] = [];
    let size = 0;
    let interruption: WealthAccessError | null = null;
    const interrupt = (message: string) => {
        if (interruption) return;
        interruption = new WealthAccessError(message, 408);
        // Cancellation closes pending reads before the underlying source finishes cleanup.
        void reader.cancel(interruption).catch(() => undefined);
    };
    const onAbort = () =>
        interrupt("The upload was interrupted. Please try again.");
    const deadline = setTimeout(
        () => interrupt("The upload timed out. Please try again."),
        30_000,
    );
    request.signal.addEventListener("abort", onAbort, { once: true });
    if (request.signal.aborted) onAbort();
    try {
        while (true) {
            const chunk = await reader.read();
            if (interruption) throw interruption;
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > PROPERTY_PHOTO_MAX_BYTES) {
                // A disconnected source may never finish its cleanup; reject the request now.
                void reader.cancel().catch(() => undefined);
                throw new WealthAccessError(
                    "Choose a photo smaller than 4 MB",
                    413,
                );
            }
            chunks.push(chunk.value);
        }
    } finally {
        clearTimeout(deadline);
        request.signal.removeEventListener("abort", onAbort);
        reader.releaseLock();
    }

    return normalizePropertyPhoto(Buffer.concat(chunks));
}

/** Decode actual pixels, limit resource use, orient correctly and discard EXIF/GPS metadata. */
export async function normalizePropertyPhoto(bytes: Buffer) {
    if (!bytes.length || bytes.length > PROPERTY_PHOTO_MAX_BYTES)
        throw new WealthAccessError("Choose a photo smaller than 4 MB", 413);
    try {
        const image = sharp(bytes, {
            limitInputPixels: 40_000_000,
            failOn: "warning",
        });
        const metadata = await image.metadata();
        if (
            !metadata.format ||
            !["jpeg", "png", "webp"].includes(metadata.format) ||
            (metadata.pages ?? 1) !== 1
        )
            throw new Error("unsupported_photo");
        const output = await image
            .autoOrient()
            .resize({
                width: 1600,
                height: 1200,
                fit: "inside",
                withoutEnlargement: true,
            })
            .webp({ quality: 82 })
            .timeout({ seconds: 10 })
            .toBuffer();
        if (output.length > 2 * 1024 * 1024) throw new Error("photo_too_large");

        return output;
    } catch {
        throw new WealthAccessError(
            "This photo could not be read. Choose a still JPEG, PNG or WebP image up to 40 megapixels.",
            400,
        );
    }
}
