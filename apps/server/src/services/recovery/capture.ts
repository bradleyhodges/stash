import { createHash } from "node:crypto";
import { type FileHandle, open, unlink } from "node:fs/promises";
import { archiveEncryption } from "../backups/archive-crypto.js";
import {
    type StagedRecoveryInput,
    stageRecoveryInput,
} from "../backups/staged-dump.js";
import { RecoveryServiceError } from "./service-contract.js";

const HEADER_BYTES = 8;

const GZIP_MAGIC = Buffer.from([31, 139, 8]);

type ArchiveHash = "sha256" | "sha512";
type EncryptedFormat = NonNullable<ReturnType<typeof archiveEncryption>>;
type CaptureIntegrity = { hash: ArchiveHash; checksum: string };

export type CapturedRecoveryArchive = CaptureIntegrity &
    (
        | (StagedRecoveryInput & { encryption: "none"; gzip: boolean })
        | {
              encryption: EncryptedFormat;
              size: number;
              file: FileHandle;
              close(): Promise<void>;
          }
    );

interface CaptureOptions {
    stream: AsyncIterable<Uint8Array>;
    path: string;
    size: number;
    signal: AbortSignal;
    hash?: ArchiveHash;
    progress?(bytes: number): void;
}

/**
 * Capture exactly the admitted archive bytes under an owned private descriptor.
 *
 * @param options - The source stream, exact size, destination and cancellation controls.
 *
 * @returns The sealed archive or the captured encrypted envelope with its digest.
 *
 * @throws {RecoveryServiceError} If the source ends early or exceeds its admitted size.
 */
export const captureRecoveryArchive = async (
    options: CaptureOptions,
): Promise<CapturedRecoveryArchive> => {
    const { path, signal, size } = options;
    signal.throwIfAborted();
    const hash = options.hash ?? "sha512";
    const digest = createHash(hash);
    const header = Buffer.alloc(HEADER_BYTES);
    let received = 0;

    /** Count and hash the input once while preserving its original chunk order. */
    const bounded = async function* (): AsyncGenerator<
        Uint8Array,
        void,
        undefined
    > {
        for await (const chunk of options.stream) {
            signal.throwIfAborted();
            received += chunk.byteLength;
            if (received > size) throw new RecoveryServiceError("too_large");

            digest.update(chunk);
            options.progress?.(received);
            yield chunk;
        }

        signal.throwIfAborted();
        if (received !== size) throw new RecoveryServiceError("invalid_backup");
    };

    const chunks = bounded();
    let offset = 0;
    let tail: Uint8Array | undefined;
    try {
        // Retain only the format prefix and a view into the chunk that completes it
        while (offset < header.length) {
            const part = await chunks.next();
            if (part.done) break;

            const length = Math.min(header.length - offset, part.value.length);
            header.set(part.value.subarray(0, length), offset);
            offset += length;
            tail = part.value.subarray(length);
        }

        /** Reassemble the inspected prefix and untouched chunks for the staging writer. */
        const replay = async function* (): AsyncGenerator<Uint8Array> {
            yield header.subarray(0, offset);
            if (tail?.length) yield tail;
            yield* chunks;
        };

        const encryption = archiveEncryption(header);
        if (!encryption) {
            // Seal plaintext before any bytes reach the staging descriptor
            const sealed = await stageRecoveryInput(
                path,
                replay(),
                signal,
                "archive",
            );

            return {
                ...sealed,
                encryption: "none",
                gzip: header.subarray(0, GZIP_MAGIC.length).equals(GZIP_MAGIC),
                hash,
                checksum: digest.digest("hex"),
            };
        }

        // Keep the whole encrypted envelope for authentication and replay
        const file = await open(path, "wx+", 0o600);
        try {
            await unlink(path);
            await file.writeFile(replay(), { signal });

            return {
                encryption,
                size,
                file,
                hash,
                checksum: digest.digest("hex"),
                close: (): Promise<void> => file.close(),
            };
        } catch (error) {
            await file.close();
            throw error;
        }
    } finally {
        await chunks.return(undefined);
        header.fill(0);
    }
};
