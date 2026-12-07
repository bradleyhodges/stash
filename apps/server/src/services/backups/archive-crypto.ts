import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    hkdfSync,
    type KeyObject,
    randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { type FileHandle, unlink } from "node:fs/promises";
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
 * Authenticate the entire encrypted payload before allowing the caller to replay it.
 * The caller must hold the private file handle and leave its contents unchanged for every replay.
 */
export const openAuthenticatedArchive = async (
    file: FileHandle,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<(signal?: AbortSignal) => AsyncIterable<Buffer>> => {
    signal?.throwIfAborted();
    const recovery = recoverySecret(key);
    const metadata = await file.stat();
    const magic = Buffer.alloc(MAGIC.length);
    if (
        !metadata.isFile() ||
        (await file.read(magic, 0, magic.length, 0)).bytesRead !== magic.length
    )
        throw new Error("Invalid encrypted archive");

    const encryption = archiveEncryption(magic);
    const encapsulationBytes =
        encryption === PQ_BACKUP_ENCRYPTION ? KEM_CIPHERTEXT_BYTES : 0;
    const headerBytes = magic.length + encapsulationBytes + NONCE_BYTES;
    const payloadEnd = metadata.size - TAG_BYTES;
    if (encryption === null || payloadEnd < headerBytes)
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
        file.read(tag, 0, TAG_BYTES, payloadEnd),
    ]);
    if (
        headerRead.bytesRead !== headerBytes - magic.length ||
        tagRead.bytesRead !== TAG_BYTES
    )
        throw new Error("Invalid encrypted archive");

    let material = recovery;
    if (encryption === PQ_BACKUP_ENCRYPTION) {
        const { secretKey } = recipientKeys(recovery);
        try {
            const encapsulation = header.subarray(
                magic.length,
                magic.length + encapsulationBytes,
            );
            // An invalid encapsulation derives a different key and fails payload authentication.
            material = payloadKey(
                ml_kem1024.decapsulate(encapsulation, secretKey),
            );
        } finally {
            secretKey.fill(0);
        }
    }
    const nonce = header.subarray(headerBytes - NONCE_BYTES);
    const options = { authTagLength: TAG_BYTES };

    /** Confirm that every pass reads the same owned ciphertext. */
    const checkUnchanged = async () => {
        const current = await file.stat();
        if (
            current.size !== metadata.size ||
            current.mtimeMs !== metadata.mtimeMs ||
            current.ctimeMs !== metadata.ctimeMs
        )
            throw new Error("Recovery archive changed");
    };

    /** Stream the exact payload range without transferring ownership of the file handle. */
    const readPayload = async function* (readSignal = signal) {
        readSignal?.throwIfAborted();
        await checkUnchanged();
        const decipher =
            encryption === PQ_BACKUP_ENCRYPTION
                ? createDecipheriv(
                      "chacha20-poly1305",
                      material,
                      nonce,
                      options,
                  )
                : createDecipheriv("aes-256-gcm", material, nonce, options);
        decipher.setAAD(header);
        decipher.setAuthTag(tag);

        const ciphertext = Buffer.alloc(256 * 1024);
        let position = headerBytes;
        while (position < payloadEnd) {
            readSignal?.throwIfAborted();
            const { bytesRead } = await file.read(
                ciphertext,
                0,
                Math.min(ciphertext.length, payloadEnd - position),
                position,
            );
            if (!bytesRead) throw new Error("Recovery archive changed");

            position += bytesRead;
            yield decipher.update(ciphertext.subarray(0, bytesRead));
        }
        readSignal?.throwIfAborted();
        const final = decipher.final();
        await checkUnchanged();
        yield final;
    };

    // Clear the plaintext from the verification pass without sending it to the archive parser.
    for await (const chunk of readPayload()) chunk.fill(0);

    return readPayload;
};
