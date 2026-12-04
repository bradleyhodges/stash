import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    type DecipherChaCha20Poly1305,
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

/** Create a single-use staging key and clear its JavaScript bytes after copying. */
const ephemeralKey = () => {
    const bytes = randomBytes(32);
    try {
        return createSecretKey(bytes);
    } finally {
        bytes.fill(0);
    }
};

/** Encrypt one staging stream and make its authenticated bytes available to independent readers. */
const createSeal = (context: Buffer) => {
    const key = ephemeralKey();
    const nonce = randomBytes(12);
    const options = { authTagLength: AUTH_TAG_LENGTH };
    const cipher = createCipheriv("chacha20-poly1305", key, nonce, options);
    cipher.setAAD(context);

    const finalize = () => {
        const tag = cipher.getAuthTag();
        return () => {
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

/** Stage a restorable native dump, sealing the stream before disk writes when encrypted. */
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
    const bound = async function* (chunks: AsyncIterable<Buffer>) {
        let bytes = 0;

        // A larger dump would be rejected as an archive entry even after compression.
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

        return seal ? { path, decipher: seal.finalize()() } : path;
    } finally {
        output.destroy();
        await stored;
    }
};

/** Seal recovery input in a private file and replay it from the same descriptor. */
export const stageRecoveryInput = async (
    path: string,
    source: AsyncIterable<Uint8Array>,
    signal: AbortSignal,
    purpose: keyof typeof STAGING_CONTEXT,
): Promise<StagedRecoveryInput> => {
    signal.throwIfAborted();
    const file = await open(path, "wx+", 0o600);
    try {
        // Remove the directory entry before writing ciphertext. Closing the descriptor discards it.
        await unlink(path);
        const seal = createSeal(STAGING_CONTEXT[purpose]);
        const encrypted = async function* () {
            for await (const chunk of source) {
                signal.throwIfAborted();
                yield seal.cipher.update(chunk);
            }
            yield seal.cipher.final();
        };
        await file.writeFile(encrypted(), { signal });
        const { size } = await file.stat();
        const createDecipher = seal.finalize();

        /** Each reader gets its own position and authenticated stream. */
        const stream = async function* (readSignal?: AbortSignal) {
            const decipher = createDecipher();
            const buffer = Buffer.alloc(256 * 1024);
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

        return { size, stream, close: () => file.close() };
    } catch (error) {
        await file.close();
        throw error;
    }
};
