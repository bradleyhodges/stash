// src/lib/image-payload.client.ts
"use client";

import {
    base64ToBytes,
    bytesToBase64,
    isDataUrl,
    parseDataUrl,
} from "./base64";

export type ImagePayloadV1 = {
    v: 1;
    alg: "none" | "gzip";
    mime: string;
    dataB64: string; // base64 of raw bytes (alg=none) OR gzipped bytes (alg=gzip)
    originalBytes: number; // bytes before gzip (after re-encode)
    transmittedBytes: number; // bytes after gzip (or same as original)
};

export type CompressOptions = {
    /**
     * Biggest win: resize + re-encode to webp/jpeg.
     * If you keep PNGs, gzip is usually pointless.
     */
    maxDimension?: number; // e.g. 1600
    targetMime?: "image/webp" | "image/jpeg" | "image/png"; // recommend webp/jpeg
    quality?: number; // 0..1 (webp/jpeg)
    gzipLevel?: number; // 1..9 (fallback lib)
    /**
     * Hard caps to avoid creating huge payloads in memory.
     */
    maxInputBytes?: number; // e.g. 8_000_000
};

function clamp(n: number, min: number, max: number) {
    return Math.max(min, Math.min(max, n));
}

async function gzipBytesBrowser(
    bytes: Uint8Array,
    level: number,
): Promise<Uint8Array> {
    // Prefer native CompressionStream when available (fast, no dependency)
    if (typeof CompressionStream !== "undefined") {
        const cs = new CompressionStream("gzip");
        const writer = cs.writable.getWriter();
        writer.write(bytes.slice());
        await writer.close();

        const out = await new Response(cs.readable).arrayBuffer();
        return new Uint8Array(out);
    }

    // Fallback: pako (install: pnpm add pako)
    const { gzip } = await import("pako");
    return gzip(bytes, {
        level: clamp(level, 1, 9) as
            | 0
            | 1
            | 2
            | 9
            | -1
            | 3
            | 4
            | 5
            | 6
            | 7
            | 8
            | undefined,
    });
}

async function reencodeAndResize(
    inputBytes: Uint8Array,
    inputMime: string,
    opts: Required<
        Pick<CompressOptions, "maxDimension" | "targetMime" | "quality">
    >,
): Promise<{ mime: string; bytes: Uint8Array }> {
    // Decode to bitmap
    const blob = new Blob([inputBytes.slice()], { type: inputMime });
    const bitmap = await createImageBitmap(blob);

    const { width, height } = bitmap;
    const maxDim = opts.maxDimension;

    let outW = width;
    let outH = height;

    if (maxDim > 0) {
        const scale = Math.min(1, maxDim / Math.max(width, height));
        outW = Math.max(1, Math.round(width * scale));
        outH = Math.max(1, Math.round(height * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.drawImage(bitmap, 0, 0, outW, outH);

    const targetMime = opts.targetMime;
    const quality = clamp(opts.quality, 0.05, 0.98);

    const outBlob: Blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
            (b) =>
                b
                    ? resolve(b)
                    : reject(
                          new Error("Failed to encode image via canvas.toBlob"),
                      ),
            targetMime,
            targetMime === "image/png" ? undefined : quality,
        );
    });

    const outBuf = await outBlob.arrayBuffer();
    return { mime: outBlob.type || targetMime, bytes: new Uint8Array(outBuf) };
}

export async function compressBase64ImageToPayload(
    base64OrDataUrl: string,
    options: CompressOptions = {},
): Promise<ImagePayloadV1> {
    const maxInputBytes = options.maxInputBytes ?? 8_000_000;

    const { mime: inMime, base64 } = isDataUrl(base64OrDataUrl)
        ? parseDataUrl(base64OrDataUrl)
        : { mime: "application/octet-stream", base64: base64OrDataUrl };

    // Decode base64 -> bytes
    const rawBytes = base64ToBytes(base64);
    if (rawBytes.byteLength > maxInputBytes) {
        throw new Error(
            `Image too large (${rawBytes.byteLength} bytes > ${maxInputBytes})`,
        );
    }

    // Re-encode + resize (this is the real “compression”)
    const maxDimension = options.maxDimension ?? 1600;
    const targetMime = options.targetMime ?? "image/webp";
    const quality = options.quality ?? 0.82;

    // If we don't know the mime (raw base64), canvas decode may fail; keep original.
    let normalized = { mime: inMime, bytes: rawBytes };
    if (inMime.startsWith("image/")) {
        try {
            normalized = await reencodeAndResize(rawBytes, inMime, {
                maxDimension,
                targetMime,
                quality,
            });
        } catch {
            // If browser can't decode/re-encode (rare), fall back to original bytes
            normalized = { mime: inMime, bytes: rawBytes };
        }
    }

    const originalBytes = normalized.bytes.byteLength;

    // Optional gzip (often marginal). Keep only if it wins.
    const gzipLevel = options.gzipLevel ?? 6;
    let gz: Uint8Array | null = null;
    try {
        gz = await gzipBytesBrowser(normalized.bytes, gzipLevel);
    } catch {
        gz = null;
    }

    const noneB64 = bytesToBase64(normalized.bytes);
    const gzipB64 = gz ? bytesToBase64(gz) : null;

    // Compare transmitted sizes in bytes (base64 expands; but compare actual byte payload we send)
    const noneTxBytes = Math.ceil((noneB64.length * 3) / 4); // approximate
    const gzipTxBytes = gzipB64
        ? Math.ceil((gzipB64.length * 3) / 4)
        : Number.POSITIVE_INFINITY;

    if (gz && gzipB64 && gzipTxBytes + 64 < noneTxBytes) {
        return {
            v: 1,
            alg: "gzip",
            mime: normalized.mime,
            dataB64: gzipB64,
            originalBytes,
            transmittedBytes: gz.byteLength,
        };
    }

    return {
        v: 1,
        alg: "none",
        mime: normalized.mime,
        dataB64: noneB64,
        originalBytes,
        transmittedBytes: normalized.bytes.byteLength,
    };
}
