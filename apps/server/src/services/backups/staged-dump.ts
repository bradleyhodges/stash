import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    type DecipherChaCha20Poly1305,
    randomBytes,
} from "node:crypto";
import { createWriteStream } from "node:fs";
import { PassThrough, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

const AUTH_TAG_LENGTH = 16;
const DUMP_CONTEXT = Buffer.from("stash:backup:staging:database");

export type DatabaseDumpSource =
    | string
    | { path: string; decipher: DecipherChaCha20Poly1305 };

/** Create a single-use staging key and clear its JavaScript bytes after copying. */
const ephemeralKey = () => {
    const bytes = randomBytes(32);
    try {
        return createSecretKey(bytes);
    } finally {
        bytes.fill(0);
    }
};

/** Stage a native dump without persisting plaintext for an encrypted backup. */
export const stageDatabaseDump = async (
    path: string,
    encrypted: boolean,
    capture: (output: Writable) => Promise<void>,
    signal: AbortSignal,
): Promise<DatabaseDumpSource> => {
    signal.throwIfAborted();
    const key = encrypted ? ephemeralKey() : undefined;
    const nonce = key ? randomBytes(12) : undefined;
    const cipher =
        key && nonce
            ? createCipheriv("chacha20-poly1305", key, nonce, {
                  authTagLength: AUTH_TAG_LENGTH,
              })
            : undefined;
    cipher?.setAAD(DUMP_CONTEXT);

    const output = cipher ?? new PassThrough();
    const stored = pipeline(
        output,
        createWriteStream(path, { flags: "wx", mode: 0o600, flush: true }),
        { signal },
    ).then(
        () => ({ ok: true }) as const,
        (error: unknown) => ({ ok: false, error }) as const,
    );

    try {
        await capture(output);
        if (!output.destroyed && !output.writableEnded) output.end();
        const result = await stored;
        if (!result.ok) throw result.error;

        if (!key || !nonce || !cipher) return path;

        // Ciphertext has the dump's original byte length. Only memory holds the key, nonce and tag.
        const decipher = createDecipheriv("chacha20-poly1305", key, nonce, {
            authTagLength: AUTH_TAG_LENGTH,
        });
        decipher.setAAD(DUMP_CONTEXT);
        decipher.setAuthTag(cipher.getAuthTag());

        return { path, decipher };
    } finally {
        output.destroy();
        await stored;
    }
};
