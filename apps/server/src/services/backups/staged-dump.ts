import {
    type CipherChaCha20Poly1305,
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    type DecipherChaCha20Poly1305,
    type KeyObject,
    randomBytes,
} from "node:crypto";
import { createWriteStream } from "node:fs";
import { open, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import { PassThrough, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MAX_BACKUP_ARCHIVE_ENTRY_BYTES } from "./contracts.js";
import { backupWriteBudget } from "./private-files.js";

const AUTH_TAG_LENGTH = 16;
const STAGING_KEY_BYTES = 32;
const STAGING_NONCE_BYTES = 12;
const STAGING_READ_BYTES = 256 * 1024;

const STAGING_CONTEXT = {
    database: Buffer.from("stash:backup:staging:database"),
    archive: Buffer.from("stash:backup:staging:archive"),
};

export type DatabaseDumpSource =
    | string
    | { path: string; decipher: DecipherChaCha20Poly1305 };

/** Replay a staged native archive without furnishing a plaintext file path. */
export interface RecoveryDumpInput {
    size: number;
    stream(signal?: AbortSignal): AsyncIterable<Buffer>;
}

export interface StagedRecoveryInput extends RecoveryDumpInput {
    close(): Promise<void>;
}

/** Create a single-use native staging key and clear its temporary bytes. */
const ephemeralKey = (): KeyObject => {
    const bytes = randomBytes(STAGING_KEY_BYTES);
    try {
        return createSecretKey(bytes);
    } finally {
        bytes.fill(0);
    }
};

interface StagingSeal {
    cipher: CipherChaCha20Poly1305;
    finalize: () => () => DecipherChaCha20Poly1305;
}

/**
 * Encrypt one staging stream and make the resulting ciphertext replayable.
 *
 * @param context - The authenticated purpose of the staged bytes.
 *
 * @returns A write cipher and a reader factory available after finalization.
 */
const createSeal = (context: Buffer): StagingSeal => {
    const key = ephemeralKey();
    const nonce = randomBytes(STAGING_NONCE_BYTES);
    const options = { authTagLength: AUTH_TAG_LENGTH };
    const cipher = createCipheriv("chacha20-poly1305", key, nonce, options);
    cipher.setAAD(context);

    /** Capture the tag after writing so independent readers can verify the same ciphertext. */
    const finalize = (): (() => DecipherChaCha20Poly1305) => {
        const tag = cipher.getAuthTag();

        return (): DecipherChaCha20Poly1305 => {
            const decipher = createDecipheriv(
                "chacha20-poly1305",
                key,
                nonce,
                options,
            );
            decipher.setAAD(context);
            decipher.setAuthTag(tag);

            return decipher;
        };
    };

    return { cipher, finalize };
};

/**
 * Stage a native PostgreSQL dump, encrypting its stream when requested.
 *
 * @param path - The exclusive destination in the private work directory.
 * @param encrypted - Whether the staged bytes must be encrypted.
 * @param capture - Sends the native dump to the staging stream.
 * @param signal - Cancels the capture and write pipeline.
 * @param maxBytes - The largest uncompressed dump the archive can contain.
 *
 * @returns The staged path and, when encrypted, its authenticated reader.
 *
 * @throws {Error} If the capture fails, exceeds its budget or is cancelled.
 */
export const stageDatabaseDump = async (
    path: string,
    encrypted: boolean,
    capture: (output: Writable) => Promise<void>,
    signal: AbortSignal,
    maxBytes: number = MAX_BACKUP_ARCHIVE_ENTRY_BYTES,
): Promise<DatabaseDumpSource> => {
    signal.throwIfAborted();
    if (
        !Number.isSafeInteger(maxBytes) ||
        maxBytes < 1 ||
        maxBytes > MAX_BACKUP_ARCHIVE_ENTRY_BYTES
    )
        throw new Error("Invalid database dump staging limit");

    const checkSpace = backupWriteBudget(dirname(path));
    /**
     * Meter every chunk before it reaches the staging destination.
     *
     * @param chunks - The native PostgreSQL dump stream.
     *
     * @returns The original chunks once their size and write budget are checked.
     */
    const bound = async function* (
        chunks: AsyncIterable<Buffer>,
    ): AsyncGenerator<Buffer> {
        let bytes = 0;

        // Bound the uncompressed dump because the archive limit applies before compression
        for await (const chunk of chunks) {
            bytes += chunk.length;
            if (bytes > maxBytes)
                throw new Error(
                    "Database dump exceeds the supported backup entry limit",
                );

            await checkSpace(chunk.length);
            yield chunk;
        }
    };

    // Open an exclusive private destination and start draining the capture pipe
    const seal = encrypted ? createSeal(STAGING_CONTEXT.database) : undefined;
    const output = new PassThrough();
    const destination = createWriteStream(path, {
        flags: "wx",
        mode: 0o600,
        flush: true,
    });
    const stored = (
        seal
            ? pipeline(output, bound, seal.cipher, destination, { signal })
            : pipeline(output, bound, destination, { signal })
    ).then(
        () => ({ ok: true }) as const,
        (error: unknown) => ({ ok: false, error }) as const,
    );

    try {
        await capture(output);
        if (!output.destroyed && !output.writableEnded) output.end();
        const result = await stored;
        if (!result.ok) throw result.error;

        // Access the authentication tag only after the pipeline finished writing
        return seal ? { path, decipher: seal.finalize()() } : path;
    } finally {
        output.destroy();
        await stored;
    }
};

/**
 * Seal recovery input and replay it from an unlinked private descriptor.
 *
 * @param path - The temporary path used to open the file exclusively before unlinking it.
 * @param source - The unencrypted recovery input stream.
 * @param signal - Cancels initial capture.
 * @param purpose - Separates the authenticated contexts for archives and native dumps.
 *
 * @returns The staged reader, byte size and descriptor cleanup.
 *
 * @throws {Error} If staging fails or is cancelled.
 */
export const stageRecoveryInput = async (
    path: string,
    source: AsyncIterable<Uint8Array>,
    signal: AbortSignal,
    purpose: keyof typeof STAGING_CONTEXT,
): Promise<StagedRecoveryInput> => {
    signal.throwIfAborted();
    const file = await open(path, "wx+", 0o600);
    try {
        // Unlink before writing so closing the descriptor discards the staged bytes
        await unlink(path);
        const seal = createSeal(STAGING_CONTEXT[purpose]);

        /** Encrypt persisted chunks and finalize the authentication tag. */
        const encrypted = async function* (): AsyncGenerator<Buffer> {
            for await (const chunk of source) {
                signal.throwIfAborted();
                yield seal.cipher.update(chunk);
            }
            yield seal.cipher.final();
        };

        await file.writeFile(encrypted(), { signal });
        const { size } = await file.stat();
        const createDecipher = seal.finalize();

        /**
         * Replay the authenticated payload using an independent read position.
         *
         * @param readSignal - Cancels the reader without closing the shared descriptor.
         *
         * @returns The replayed plaintext chunks.
         */
        const stream = async function* (
            readSignal?: AbortSignal,
        ): AsyncGenerator<Buffer> {
            const decipher = createDecipher();
            const buffer = Buffer.alloc(STAGING_READ_BYTES);
            let position = 0;
            while (position < size) {
                readSignal?.throwIfAborted();
                const { bytesRead } = await file.read(
                    buffer,
                    0,
                    Math.min(buffer.length, size - position),
                    position,
                );
                if (!bytesRead) throw new Error("Recovery staging changed");

                position += bytesRead;
                yield decipher.update(buffer.subarray(0, bytesRead));
            }

            readSignal?.throwIfAborted();
            yield decipher.final();
        };

        return { size, stream, close: (): Promise<void> => file.close() };
    } catch (error) {
        await file.close();
        throw error;
    }
};
