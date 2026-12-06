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

/** Capture exactly the admitted bytes, sealing any archive without an encrypted envelope. */
export const captureRecoveryArchive = async (options: {
    stream: AsyncIterable<Uint8Array>;
    path: string;
    size: number;
    signal: AbortSignal;
    hash?: ArchiveHash;
    progress?(bytes: number): void;
}): Promise<CapturedRecoveryArchive> => {
    const { path, signal, size } = options;
    signal.throwIfAborted();
    const hash = options.hash ?? "sha512";
    const digest = createHash(hash);
    const header = Buffer.alloc(HEADER_BYTES);
    let received = 0;

    /** Count and hash the input once while preserving its original chunk order. */
    const bounded = async function* () {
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
        // Hold only the format prefix and a view into the chunk that completes it.
        while (offset < header.length) {
            const part = await chunks.next();
            if (part.done) break;

            const length = Math.min(header.length - offset, part.value.length);
            header.set(part.value.subarray(0, length), offset);
            offset += length;
            tail = part.value.subarray(length);
        }

        const replay = async function* () {
            yield header.subarray(0, offset);
            if (tail?.length) yield tail;
            yield* chunks;
        };
        const encryption = archiveEncryption(header);
        if (!encryption) {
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

        // A complete encrypted envelope can be authenticated and replayed directly from its descriptor.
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
                close: () => file.close(),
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
