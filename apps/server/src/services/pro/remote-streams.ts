import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, lstat, open, unlink } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import type { BackupChecksum } from "../backups/contracts.js";
import { syncDirectory } from "../backups/private-files.js";
import { cancelled, ProError } from "./errors.js";
import type { RemoteBackup } from "./remote-contracts.js";

// This exact project origin was verified from the deployed backend configuration
const STORAGE_ORIGIN = "https://povjzlybledcbjhiqwup.supabase.co";
const MAX_UPLOAD_GRANT_MS = 7_200_000;
const MAX_DOWNLOAD_GRANT_MS = 60_000;
const GRANT_CLOCK_SKEW_MS = 5_000;
const MAX_STORAGE_JSON_BYTES = 65_536;
const ARCHIVE_CHUNK_BYTES = 65_536;

interface TransferDeadline {
    signal: AbortSignal;
    timedOut: () => boolean;
    close: () => void;
}

export type ArchiveDownloadDestination =
    | string
    | ((
          stream: AsyncIterable<Buffer>,
          expected: RemoteBackup,
          signal: AbortSignal,
      ) => Promise<void>);

/**
 * Restrict a signed capability to the configured Storage project and backup object.
 *
 * @param url - The signed URL supplied by Pro.
 * @param id - The backup ID the request authenticated.
 * @param kind - The transfer direction, which determines the path and grant lifetime.
 * @param expiresAt - The expiry declared by the authenticated endpoint.
 * @param now - The current time in milliseconds since the Unix epoch.
 *
 * @returns The validated Storage URL.
 *
 * @throws {ProError} If the origin, path, token query or expiry is invalid.
 */
export const validateSignedUrl = (
    url: string,
    id: string,
    kind: "upload" | "download",
    expiresAt: string,
    now: number,
): URL => {
    try {
        const parsed = new URL(url);
        const expiry = Date.parse(expiresAt);
        const age =
            kind === "upload" ? MAX_UPLOAD_GRANT_MS : MAX_DOWNLOAD_GRANT_MS;
        const expected = `/storage/v1/object/${kind === "upload" ? "upload/sign" : "sign"}/stash_backup/pro-v1/${id}.stash`;

        // Match the complete capability scope before any network operation
        if (
            parsed.origin !== STORAGE_ORIGIN ||
            parsed.pathname !== expected ||
            parsed.username ||
            parsed.password ||
            parsed.hash ||
            [...parsed.searchParams].length !== 1 ||
            !/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(
                parsed.searchParams.get("token") ?? "",
            ) ||
            !Number.isFinite(expiry) ||
            expiry <= now ||
            expiry > now + age + GRANT_CLOCK_SKEW_MS
        )
            throw new Error();

        return parsed;
    } catch {
        throw new ProError("invalid_response");
    }
};

/** Abort waiting for a transport even when an injected adapter ignores its signal. */
const abortable = async <T>(
    promise: Promise<T>,
    signal: AbortSignal,
): Promise<T> => {
    cancelled(signal);

    return new Promise<T>((resolve, reject) => {
        const abort = () => reject(new ProError("cancelled"));
        signal.addEventListener("abort", abort, { once: true });
        promise
            .then(resolve, reject)
            .finally(() => signal.removeEventListener("abort", abort));
        if (signal.aborted) abort();
    });
};

/** Use the signed URL without redirects or caching and dispose of a response that arrives after cancellation. */
const send = async (
    fetcher: typeof fetch,
    url: URL,
    init: RequestInit,
    signal: AbortSignal,
): Promise<Response> => {
    const operation = Promise.resolve()
        .then(() => {
            cancelled(signal);

            return fetcher(url, {
                ...init,
                signal,
                redirect: "error",
                cache: "no-store",
            });
        })
        .then((response) => {
            if (signal.aborted) {
                void response.body?.cancel().catch(() => {});
                throw new ProError("cancelled");
            }

            return response;
        });

    return abortable(operation, signal);
};

/** Bound Storage acknowledgments by both bytes and cancellation before parsing them. */
const smallJson = async (
    response: Response,
    signal: AbortSignal,
): Promise<unknown> => {
    if (
        response.headers
            .get("Content-Type")
            ?.split(";")[0]
            ?.trim()
            .toLowerCase() !== "application/json" ||
        !response.body
    )
        throw new ProError("invalid_response");
    const length = response.headers.get("Content-Length");
    if (
        length &&
        (!/^\d+$/.test(length) || Number(length) > MAX_STORAGE_JSON_BYTES)
    )
        throw new ProError("invalid_response");

    // Bound the bytes read even when Storage omits Content-Length
    const reader = response.body.getReader();
    const abort = () => {
        void reader.cancel().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
        const chunks: Uint8Array[] = [];
        let total = 0;
        for (;;) {
            cancelled(signal);
            const part = await abortable(reader.read(), signal);
            if (part.done) break;
            total += part.value.byteLength;
            if (total > MAX_STORAGE_JSON_BYTES)
                throw new ProError("invalid_response");
            chunks.push(part.value);
        }

        return JSON.parse(
            new TextDecoder("utf-8", { fatal: true }).decode(
                Buffer.concat(chunks),
            ),
        ) as unknown;
    } catch (error) {
        if (error instanceof ProError) throw error;
        throw new ProError("invalid_response");
    } finally {
        signal.removeEventListener("abort", abort);
        void reader.cancel().catch(() => {});
        reader.releaseLock();
    }
};

/** Validate the byte count and declared checksum while forwarding the stream. */
const counter = (expected: BackupChecksum): Transform => {
    let size = 0;
    const hash = createHash(
        expected.sha512 !== undefined ? "sha512" : "sha256",
    );
    const checksum = expected.sha512 ?? expected.sha256;

    return new Transform({
        transform(chunk: Buffer, _encoding, done) {
            size += chunk.length;
            if (size > expected.size) {
                done(new ProError("backup_invalid"));

                return;
            }
            hash.update(chunk);
            done(null, chunk);
        },
        flush(done) {
            done(
                size === expected.size && hash.digest("hex") === checksum
                    ? undefined
                    : new ProError("backup_invalid"),
            );
        },
    });
};

/** Combine caller cancellation and a transfer timer while retaining the cause for error mapping. */
const deadline = (signal: AbortSignal, timeoutMs: number): TransferDeadline => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    return {
        signal: AbortSignal.any([signal, controller.signal]),
        timedOut: () => controller.signal.aborted,
        close: () => {
            clearTimeout(timer);
            controller.abort();
        },
    };
};

/** Read response chunks until the local pipeline ends or cancels. */
async function* responseChunks(
    body: ReadableStream<Uint8Array>,
    signal: AbortSignal,
): AsyncGenerator<Uint8Array, void, unknown> {
    const reader = body.getReader();
    try {
        for (;;) {
            const part = await abortable(reader.read(), signal);
            cancelled(signal);
            if (part.done) return;
            yield part.value;
        }
    } finally {
        // Release the reader before any provider cancellation acknowledgment so it cannot hold the local file open
        void reader.cancel().catch(() => {});
        reader.releaseLock();
    }
}

/**
 * Upload through a verified regular file handle with bounded streaming and no Pro headers.
 *
 * @param fetcher - The instance-configured transport.
 * @param url - The validated signed upload capability.
 * @param path - The absolute path to the local archive.
 * @param expected - The captured byte count and checksum.
 * @param signal - The caller cancellation signal.
 * @param timeoutMs - The upload deadline in milliseconds.
 *
 * @throws {ProError} If the archive changed, Storage rejects the transfer or the deadline expires.
 */
export const uploadArchive = async (
    fetcher: typeof fetch,
    url: URL,
    path: string,
    expected: BackupChecksum,
    signal: AbortSignal,
    timeoutMs: number,
): Promise<void> => {
    if (!isAbsolute(path)) throw new ProError("backup_invalid");
    const limit = deadline(signal, timeoutMs);
    let response: Response | undefined;
    let file: Awaited<ReturnType<typeof open>> | undefined;
    let source:
        | ReturnType<Awaited<ReturnType<typeof open>>["createReadStream"]>
        | undefined;
    let checking: Transform | undefined;
    let pumping: Promise<void> | undefined;
    let streamError: unknown;

    try {
        cancelled(limit.signal);

        // Compare the opened file with the path inspection before streaming it
        const before = await lstat(path);
        if (
            !before.isFile() ||
            before.isSymbolicLink() ||
            before.size !== expected.size
        )
            throw new ProError("backup_invalid");
        file = await open(
            path,
            constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
        );
        const actual = await file.stat();
        if (
            !actual.isFile() ||
            actual.ino !== before.ino ||
            actual.dev !== before.dev ||
            actual.size !== expected.size
        )
            throw new ProError("backup_invalid");

        // Enforce the captured size and checksum on the bytes sent to Storage
        source = file.createReadStream({
            autoClose: false,
            start: 0,
            highWaterMark: ARCHIVE_CHUNK_BYTES,
            signal: limit.signal,
        });
        checking = counter(expected);
        pumping = pipeline(source, checking, { signal: limit.signal });
        void pumping.catch((error: unknown) => {
            streamError = error;
        });
        const init: RequestInit & { duplex: "half" } = {
            method: "PUT",
            headers: {
                "Content-Type": "application/octet-stream",
                "Content-Length": String(expected.size),
            },
            body: Readable.toWeb(checking) as ReadableStream<Uint8Array>,
            duplex: "half",
        };
        response = await send(fetcher, url, init, limit.signal);

        // Treat duplicate receipts as tentative until the authenticated completion request verifies the object
        if (response.status === 409) return;
        if (response.status === 400) {
            // Storage can wrap the duplicate status in its JSON error response
            const duplicate = z
                .object({
                    statusCode: z.literal("409"),
                    error: z.literal("Duplicate"),
                })
                .safeParse(
                    await smallJson(response, limit.signal).catch(() => null),
                );
            if (duplicate.success) return;
        }
        if (response.status !== 200)
            throw new ProError(
                response.status === 413
                    ? "payload_too_large"
                    : "service_unavailable",
            );
        await abortable(pumping, limit.signal);
        const parsed = z
            .strictObject({
                Key: z.literal(
                    `stash_backup/${url.pathname.split("/stash_backup/")[1]}`,
                ),
                Id: z.uuid().optional(),
                version: z.uuid().optional(),
            })
            .safeParse(await smallJson(response, limit.signal));
        if (!parsed.success) throw new ProError("invalid_response");
    } catch (error) {
        if (signal.aborted) throw new ProError("cancelled");
        if (limit.timedOut()) throw new ProError("request_timeout");
        if (streamError instanceof ProError) throw streamError;
        if (error instanceof ProError) throw error;
        throw new ProError(file ? "service_unavailable" : "backup_invalid");
    } finally {
        limit.close();
        source?.destroy();
        checking?.destroy();
        await pumping?.catch(() => {});
        await file?.close();
        void response?.body?.cancel().catch(() => {});
    }
};

/**
 * Verify the archive while streaming to a caller or staging a private file.
 *
 * @param fetcher - The instance-configured transport.
 * @param url - The validated signed download capability.
 * @param destination - An absolute new file path or a callback that consumes the stream.
 * @param expected - The authenticated archive metadata and checksum.
 * @param signal - The caller cancellation signal.
 * @param timeoutMs - The transfer deadline in milliseconds.
 *
 * @throws {ProError} If the transfer cannot be verified or the destination cannot be published safely.
 */
export const downloadArchive = async (
    fetcher: typeof fetch,
    url: URL,
    destination: ArchiveDownloadDestination,
    expected: RemoteBackup,
    signal: AbortSignal,
    timeoutMs: number,
): Promise<void> => {
    if (typeof destination === "string" && !isAbsolute(destination))
        throw new ProError("backup_invalid");
    const limit = deadline(signal, timeoutMs);
    let response: Response | undefined;
    let file: Awaited<ReturnType<typeof open>> | undefined;
    let staging: string | undefined;
    let failure: ProError | undefined;
    let output:
        | ReturnType<Awaited<ReturnType<typeof open>>["createWriteStream"]>
        | undefined;

    try {
        response = await send(
            fetcher,
            url,
            { headers: { "Accept-Encoding": "identity" } },
            limit.signal,
        );

        // Require the expected uncompressed response before exposing its bytes to the pipeline
        if (
            response.status !== 200 ||
            !response.body ||
            response.headers.get("Content-Length") !== String(expected.size) ||
            response.headers.get("Content-Type")?.split(";")[0]?.trim() !==
                "application/octet-stream" ||
            (response.headers.get("Content-Encoding") &&
                response.headers.get("Content-Encoding") !== "identity")
        )
            throw new ProError("invalid_response");
        const body = response.body;
        const source = (options?: { signal?: AbortSignal }) =>
            responseChunks(body, options?.signal ?? limit.signal);
        if (typeof destination !== "string") {
            await pipeline(
                source,
                counter(expected),
                async (stream, options) =>
                    destination(
                        stream,
                        expected,
                        options?.signal ?? limit.signal,
                    ),
                { signal: limit.signal },
            );
            return;
        }

        // Stage file downloads privately until the stream and file sync have completed
        const directory = dirname(destination);
        const temporary = join(directory, `.download-${randomUUID()}.tmp`);
        file = await open(temporary, "wx", 0o600);
        staging = temporary;
        output = file.createWriteStream({ autoClose: false });
        await pipeline(source, counter(expected), output, {
            signal: limit.signal,
        });
        await file.sync();

        // Destroy the stream before closing the handle because it retains a reference after finish
        output.destroy();
        await file.close();
        cancelled(limit.signal);

        // Link the complete archive atomically while preserving any existing destination
        await link(staging, destination);
        await syncDirectory(directory);
    } catch (error) {
        if (signal.aborted) failure = new ProError("cancelled");
        else if (limit.timedOut()) failure = new ProError("request_timeout");
        else if (error instanceof ProError) failure = error;
        else failure = new ProError("backup_invalid");
    } finally {
        limit.close();
        output?.destroy();
        void response?.body?.cancel().catch(() => {});
    }

    // Attempt both cleanup steps and retain the original transfer failure if cleanup also fails
    const cleanup: unknown[] = [];
    await file?.close().catch((error: unknown) => cleanup.push(error));
    if (staging)
        await unlink(staging).catch((error: unknown) => cleanup.push(error));
    if (cleanup.length)
        throw new ProError("storage_unavailable", undefined, undefined, {
            cause: new AggregateError(
                failure ? [failure, ...cleanup] : cleanup,
            ),
        });
    if (failure) throw failure;
};
