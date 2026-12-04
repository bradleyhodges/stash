import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    type DecipherChaCha20Poly1305,
    type DecipherGCM,
    hkdfSync,
    type KeyObject,
    randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, unlink } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ml_kem1024 } from "@noble/post-quantum/ml-kem.js";
import { PQ_BACKUP_ENCRYPTION } from "@repo/shared/backup-integrity.ts";

// Both versions authenticate the full header. Version 2 adds a 1568-byte KEM encapsulation after the magic.
const LEGACY_MAGIC = Buffer.from("STASHBK1", "ascii");
const MAGIC = Buffer.from("STASHBK2", "ascii");
const KEM_CIPHERTEXT_BYTES = 1568;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const EMPTY_SALT = Buffer.alloc(0);
const RECIPIENT_CONTEXT = Buffer.from("stash:backup:v2:ml-kem-1024:recipient");
const PAYLOAD_CONTEXT = Buffer.from(
    "stash:backup:v2:chacha20-poly1305:payload",
);

/** Identify a supported encrypted header before recovery opens the payload. */
export const archiveEncryption = (magic: Buffer) => {
    if (magic.equals(MAGIC)) return PQ_BACKUP_ENCRYPTION;
    if (magic.equals(LEGACY_MAGIC)) return "aes-256-gcm";
    return null;
};

/** Copy the original 32-byte recovery credential into a native key object. */
const recoverySecret = (key: Uint8Array): KeyObject => {
    if (!(key instanceof Uint8Array) || key.byteLength !== 32)
        throw new Error("A backup recovery key must contain exactly 32 bytes");

    return createSecretKey(key);
};

/** Regenerate the recovery recipient so existing exported keys remain usable. */
const recipientKeys = (recovery: KeyObject) => {
    const seed = new Uint8Array(
        hkdfSync("sha512", recovery, EMPTY_SALT, RECIPIENT_CONTEXT, 64),
    );
    try {
        return ml_kem1024.keygen(seed);
    } finally {
        seed.fill(0);
    }
};

/** Turn a fresh KEM secret into a payload key and clear intermediate key bytes. */
const payloadKey = (sharedSecret: Uint8Array): KeyObject => {
    try {
        const bytes = new Uint8Array(
            hkdfSync("sha512", sharedSecret, EMPTY_SALT, PAYLOAD_CONTEXT, 32),
        );
        try {
            return createSecretKey(bytes);
        } finally {
            bytes.fill(0);
        }
    } finally {
        sharedSecret.fill(0);
    }
};

/** Never overwrite an existing archive, and remove only a file this operation created. */
async function writeExclusive(
    path: string,
    source: AsyncIterable<Uint8Array>,
    signal?: AbortSignal,
) {
    signal?.throwIfAborted();
    let created = false;
    const output = createWriteStream(path, {
        flags: "wx",
        mode: 0o600,
        flush: true,
    });
    output.once("open", () => {
        created = true;
    });
    try {
        await pipeline(Readable.from(source, { objectMode: false }), output, {
            signal,
        });
    } catch (error) {
        if (created) {
            try {
                await unlink(path);
            } catch (cleanupError) {
                throw new AggregateError(
                    [error, cleanupError],
                    "Incomplete backup output could not be removed",
                );
            }
        }
        throw error;
    }
}

/** Encrypt the compressed stream under a fresh encapsulation and a ChaCha20-Poly1305 nonce. */
export const encryptArchiveChunks = async function* (
    source: AsyncIterable<Buffer>,
    key: Uint8Array,
    signal?: AbortSignal,
): AsyncGenerator<Buffer> {
    signal?.throwIfAborted();
    const { publicKey, secretKey } = recipientKeys(recoverySecret(key));
    secretKey.fill(0);
    const { cipherText, sharedSecret } = ml_kem1024.encapsulate(publicKey);
    const material = payloadKey(sharedSecret);
    const nonce = randomBytes(NONCE_BYTES);
    const header = Buffer.concat([MAGIC, cipherText, nonce]);
    const cipher = createCipheriv("chacha20-poly1305", material, nonce, {
        authTagLength: TAG_BYTES,
    });
    cipher.setAAD(header);

    yield header;
    for await (const chunk of source) {
        signal?.throwIfAborted();
        yield cipher.update(chunk);
    }
    yield cipher.final();
    yield cipher.getAuthTag();
};

/** Encrypt an existing compressed archive into a newly created private file. */
export const encryptArchive = async (
    input: string,
    output: string,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<void> => {
    async function* plaintext() {
        yield* createReadStream(input, { signal });
    }
    await writeExclusive(
        output,
        encryptArchiveChunks(plaintext(), key, signal),
        signal,
    );
};

/**
 * Decrypt into a private staging file. The caller must not extract or restore from it
 * until this promise resolves because authentication completes at the end of the stream.
 */
export const decryptArchive = async (
    input: string,
    output: string,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<void> => {
    const recovery = recoverySecret(key);
    signal?.throwIfAborted();
    const file = await open(input, "r");
    try {
        const metadata = await file.stat();
        const magic = Buffer.alloc(MAGIC.length);
        if (
            !metadata.isFile() ||
            (await file.read(magic, 0, magic.length, 0)).bytesRead !==
                magic.length
        )
            throw new Error("Invalid encrypted archive");

        const encryption = archiveEncryption(magic);
        const encapsulationBytes =
            encryption === PQ_BACKUP_ENCRYPTION ? KEM_CIPHERTEXT_BYTES : 0;
        const headerBytes = magic.length + encapsulationBytes + NONCE_BYTES;
        if (encryption === null || metadata.size < headerBytes + TAG_BYTES)
            throw new Error("Invalid encrypted archive");

        const header = Buffer.alloc(headerBytes);
        magic.copy(header);
        const tag = Buffer.alloc(TAG_BYTES);
        const [headerRead, tagRead] = await Promise.all([
            file.read(
                header,
                magic.length,
                headerBytes - magic.length,
                magic.length,
            ),
            file.read(tag, 0, TAG_BYTES, metadata.size - TAG_BYTES),
        ]);
        if (
            headerRead.bytesRead !== headerBytes - magic.length ||
            tagRead.bytesRead !== TAG_BYTES
        )
            throw new Error("Invalid encrypted archive");

        const nonce = header.subarray(headerBytes - NONCE_BYTES);
        const authTagLength = TAG_BYTES;
        let decipher: DecipherChaCha20Poly1305 | DecipherGCM;
        if (encryption === PQ_BACKUP_ENCRYPTION) {
            const { secretKey } = recipientKeys(recovery);
            try {
                const encapsulation = header.subarray(
                    magic.length,
                    magic.length + encapsulationBytes,
                );
                // Invalid encapsulations yield a different secret and fail the payload tag check.
                const material = payloadKey(
                    ml_kem1024.decapsulate(encapsulation, secretKey),
                );
                decipher = createDecipheriv(
                    "chacha20-poly1305",
                    material,
                    nonce,
                    { authTagLength },
                );
            } finally {
                secretKey.fill(0);
            }
        } else {
            decipher = createDecipheriv("aes-256-gcm", recovery, nonce, {
                authTagLength,
            });
        }
        decipher.setAAD(header);
        decipher.setAuthTag(tag);
        async function* decrypted() {
            if (metadata.size > headerBytes + TAG_BYTES) {
                const ciphertext = file.createReadStream({
                    start: headerBytes,
                    end: metadata.size - TAG_BYTES - 1,
                    autoClose: false,
                    signal,
                });
                for await (const chunk of ciphertext)
                    yield decipher.update(chunk);
            }
            yield decipher.final();
        }
        await writeExclusive(output, decrypted(), signal);
    } catch (error) {
        // A cleanup failure means sensitive staging data may remain, even after cancellation.
        if (error instanceof AggregateError) throw error;
        if (signal?.aborted)
            throw new DOMException("Backup operation cancelled", "AbortError");
        throw new Error(
            "Backup could not be decrypted. Check the recovery key and archive.",
            { cause: error },
        );
    } finally {
        await file.close();
    }
};
