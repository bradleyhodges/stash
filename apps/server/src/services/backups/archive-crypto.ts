import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, unlink } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

// Version 1: magic (8), random nonce (12), ciphertext, authentication tag (16).
// The complete header is authenticated; callers publish an archive only after this resolves.
const MAGIC = Buffer.from("STASHBK1", "ascii");
const NONCE_BYTES = 12;
const HEADER_BYTES = MAGIC.length + NONCE_BYTES;
const TAG_BYTES = 16;

function secret(bytes: Uint8Array) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength !== 32)
        throw new Error("A backup recovery key must contain exactly 32 bytes");

    return createSecretKey(bytes);
}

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

/** Stream an archive into an exclusive, authenticated AES-256-GCM file using a fresh nonce. */
export async function encryptArchive(
    input: string,
    output: string,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<void> {
    const material = secret(key);
    signal?.throwIfAborted();
    const nonce = randomBytes(NONCE_BYTES);
    const header = Buffer.concat([MAGIC, nonce]);
    const cipher = createCipheriv("aes-256-gcm", material, nonce, {
        authTagLength: TAG_BYTES,
    });
    cipher.setAAD(header);

    async function* encrypted() {
        yield header;
        for await (const chunk of createReadStream(input, { signal }))
            yield cipher.update(chunk);
        yield cipher.final();
        yield cipher.getAuthTag();
    }
    await writeExclusive(output, encrypted(), signal);
}

/**
 * Decrypt into a private staging file. The caller must not extract or restore from it
 * until this promise resolves: GCM authenticates the complete archive at the end.
 */
export async function decryptArchive(
    input: string,
    output: string,
    key: Uint8Array,
    signal?: AbortSignal,
): Promise<void> {
    const material = secret(key);
    signal?.throwIfAborted();
    const file = await open(input, "r");
    try {
        const metadata = await file.stat();
        if (!metadata.isFile() || metadata.size < HEADER_BYTES + TAG_BYTES)
            throw new Error("Invalid encrypted archive");
        const header = Buffer.alloc(HEADER_BYTES);
        const tag = Buffer.alloc(TAG_BYTES);
        const [headerRead, tagRead] = await Promise.all([
            file.read(header, 0, HEADER_BYTES, 0),
            file.read(tag, 0, TAG_BYTES, metadata.size - TAG_BYTES),
        ]);
        if (
            headerRead.bytesRead !== HEADER_BYTES ||
            tagRead.bytesRead !== TAG_BYTES ||
            !header.subarray(0, MAGIC.length).equals(MAGIC)
        )
            throw new Error("Invalid encrypted archive");
        const decipher = createDecipheriv(
            "aes-256-gcm",
            material,
            header.subarray(MAGIC.length),
            { authTagLength: TAG_BYTES },
        );
        decipher.setAAD(header);
        decipher.setAuthTag(tag);
        async function* decrypted() {
            if (metadata.size > HEADER_BYTES + TAG_BYTES) {
                const ciphertext = file.createReadStream({
                    start: HEADER_BYTES,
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
}
