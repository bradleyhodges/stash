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

const LEGACY_MAGIC = Buffer.from("STASHBK1", "ascii");

const MAGIC = Buffer.from("STASHBK2", "ascii");

// Both formats authenticate the header and version 2 appends a KEM encapsulation
const KEM_CIPHERTEXT_BYTES = 1568;
const KEM_SEED_BYTES = 64;
const RECOVERY_KEY_BYTES = 32;
const PAYLOAD_KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const PAYLOAD_READ_BYTES = 256 * 1024;

const EMPTY_SALT = Buffer.alloc(0);

const RECIPIENT_CONTEXT = Buffer.from("stash:backup:v2:ml-kem-1024:recipient");

const PAYLOAD_CONTEXT = Buffer.from(
    "stash:backup:v2:chacha20-poly1305:payload",
);

/**
 * Identify the archive encryption format from its magic bytes.
 *
 * @param magic - The fixed-width header prefix read from the archive.
 *
 * @returns The supported encryption format or null for an unknown header.
 */
export const archiveEncryption = (
    magic: Buffer,
): typeof PQ_BACKUP_ENCRYPTION | "aes-256-gcm" | null => {
    if (magic.equals(MAGIC)) return PQ_BACKUP_ENCRYPTION;
    if (magic.equals(LEGACY_MAGIC)) return "aes-256-gcm";

    return null;
};

/**
 * Encrypt a compressed archive with a fresh encapsulation and cipher nonce.
 *
 * @param source - The compressed archive bytes.
 * @param key - The exportable recovery key that derives the recipient.
 * @param signal - Cancels production of the encrypted chunks.
 *
 * @returns An iterator yielding the header, ciphertext and authentication tag in order.
 */
export const encryptArchiveChunks = async function* (
    source: AsyncIterable<Buffer>,
    key: Uint8Array,
    signal?: AbortSignal,
): AsyncGenerator<Buffer> {
    signal?.throwIfAborted();

    // Derive a fresh payload key and authenticate the complete format header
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

    // Emit the header once before writing the ciphertext and final authentication tag
    yield header;
    for await (const chunk of source) {
        signal?.throwIfAborted();
        yield cipher.update(chunk);
    }
    yield cipher.final();
    yield cipher.getAuthTag();
};

/**
 * Encrypt an existing compressed archive into a new private file.
 *
 * @param input - The compressed source archive.
 * @param output - The exclusive destination path.
 * @param key - The recovery key that derives the recipient.
 * @param signal - Cancels both reading and writing.
 */
export const encryptArchive = async (
    input: string,
    output: string,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<void> => {
    /** Open the source lazily when the encrypted output pipeline consumes it. */
    async function* plaintext(): AsyncGenerator<Buffer> {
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
 *
 * @param file - The owned private archive descriptor, kept open and unchanged during replay.
 * @param key - The exported recovery key for this archive.
 * @param signal - Cancels the initial authentication pass.
 *
 * @returns A reader factory for the authenticated compressed payload.
 *
 * @throws {Error} If the archive cannot be authenticated or changes during verification.
 */
export const openAuthenticatedArchive = async (
    file: FileHandle,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<(signal?: AbortSignal) => AsyncIterable<Buffer>> => {
    signal?.throwIfAborted();

    // Read the magic and validate the expected envelope size before opening the payload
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

    // Read the remaining authenticated header and the trailing tag at fixed offsets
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

    // Legacy archives use the recovery key directly while current archives derive a payload key
    let material = recovery;
    if (encryption === PQ_BACKUP_ENCRYPTION) {
        const { secretKey } = recipientKeys(recovery);
        try {
            const encapsulation = header.subarray(
                magic.length,
                magic.length + encapsulationBytes,
            );
            // An invalid encapsulation derives a key that fails payload authentication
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
    const checkUnchanged = async (): Promise<void> => {
        const current = await file.stat();
        if (
            current.size !== metadata.size ||
            current.mtimeMs !== metadata.mtimeMs ||
            current.ctimeMs !== metadata.ctimeMs
        )
            throw new Error("Recovery archive changed");
    };

    /**
     * Stream the exact payload range through the format's authenticated reader.
     *
     * @param readSignal - Cancels this pass without closing the caller's file handle.
     *
     * @returns The compressed plaintext from the owned descriptor.
     */
    const readPayload = async function* (
        readSignal: AbortSignal | undefined = signal,
    ): AsyncGenerator<Buffer> {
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

        const ciphertext = Buffer.alloc(PAYLOAD_READ_BYTES);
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

    // Clear plaintext from the verification pass before returning a reader to the parser
    for await (const chunk of readPayload()) chunk.fill(0);

    return readPayload;
};

/** Copy the original 32-byte recovery credential into a native key object. */
const recoverySecret = (key: Uint8Array): KeyObject => {
    if (!(key instanceof Uint8Array) || key.byteLength !== RECOVERY_KEY_BYTES)
        throw new Error("A backup recovery key must contain exactly 32 bytes");

    return createSecretKey(key);
};

/**
 * Derive the same recipient key pair from an existing exported recovery key.
 *
 * @param recovery - The native recovery key object.
 *
 * @returns The ML-KEM public key and temporary private key.
 */
const recipientKeys = (
    recovery: KeyObject,
): ReturnType<typeof ml_kem1024.keygen> => {
    const seed = new Uint8Array(
        hkdfSync(
            "sha512",
            recovery,
            EMPTY_SALT,
            RECIPIENT_CONTEXT,
            KEM_SEED_BYTES,
        ),
    );
    try {
        return ml_kem1024.keygen(seed);
    } finally {
        seed.fill(0);
    }
};

/**
 * Derive the native cipher key from a KEM shared secret.
 *
 * @param sharedSecret - The temporary KEM output, cleared before returning.
 *
 * @returns The key bound to the archive payload's encryption context.
 */
const payloadKey = (sharedSecret: Uint8Array): KeyObject => {
    try {
        const bytes = new Uint8Array(
            hkdfSync(
                "sha512",
                sharedSecret,
                EMPTY_SALT,
                PAYLOAD_CONTEXT,
                PAYLOAD_KEY_BYTES,
            ),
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

/**
 * Write a stream into a new private archive path.
 *
 * @param path - The exclusive destination.
 * @param source - The encrypted bytes to write.
 * @param signal - Cancels the stream and removes any partial file this call created.
 *
 * @throws {Error} If the file already exists or writing fails.
 */
const writeExclusive = async (
    path: string,
    source: AsyncIterable<Uint8Array>,
    signal?: AbortSignal,
): Promise<void> => {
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
        // Only unlink the destination if this operation successfully opened it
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
};
