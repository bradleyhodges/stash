import "server-only";

import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    hkdfSync,
    type KeyObject,
    randomBytes,
} from "node:crypto";

const LEGACY_VERSION = "v1";

const ENVELOPE_VERSION = "v2";

const AUTH_TAG_LENGTH_BYTES = 16;

const KEY_LENGTH_BYTES = 32;

const NONCE_LENGTH_BYTES = 12;

const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;

const HEX_KEY_PATTERN = /^[\dA-Fa-f]{64}$/;

const LEGACY_AAD = Buffer.from("@repo/crypto:v1:aes-256-gcm", "utf8");

const AAD = Buffer.from("@repo/crypto:v2:chacha20-poly1305", "utf8");

/**
 * The largest accepted UTF-8 plaintext, in bytes.
 *
 * This bounds CPU and memory use for untrusted input. Large files should use a
 * streaming encryption API instead.
 */
export const MAX_PLAINTEXT_BYTES = 1024 * 1024;

const MAX_ENVELOPE_LENGTH =
    ENVELOPE_VERSION.length +
    3 +
    Math.ceil((NONCE_LENGTH_BYTES * 4) / 3) +
    Math.ceil((AUTH_TAG_LENGTH_BYTES * 4) / 3) +
    Math.ceil((MAX_PLAINTEXT_BYTES * 4) / 3);

/** Operations permanently bound to one explicitly supplied key. */
export interface Encryption {
    /** Encrypt UTF-8 text with a fresh ChaCha20-Poly1305 nonce. */
    readonly encrypt: (text: string) => string;
    /** Authenticate a current or legacy envelope and return its original plaintext. */
    readonly decrypt: (envelope: string) => string;
}

/**
 * A malformed, unsupported, tampered, or wrong-key envelope.
 *
 * One stable failure deliberately hides the failed authentication step and
 * excludes underlying cryptographic messages and credential material.
 */
export class DecryptionError extends Error {
    /** Create a decryption failure containing no input or underlying cause. */
    constructor() {
        super("Ciphertext is invalid or failed authentication.");
        this.name = "DecryptionError";
    }
}

/**
 * Create independent encryption operations without reading or changing env.
 *
 * Import this subpath (`@repo/crypto/encryption`) when the deployment key may be
 * unavailable or when recovery must use source and destination keys together.
 * The root package retains its existing environment-backed behaviour.
 *
 * @param encodedKey - Exactly 32 bytes encoded as 64 hexadecimal characters.
 *
 * @returns Independent encryption operations bound to the supplied key.
 *
 * @throws {TypeError} If the key is malformed. The message never contains it.
 */
export const createEncryption = (encodedKey: string): Encryption => {
    if (typeof encodedKey !== "string" || !HEX_KEY_PATTERN.test(encodedKey))
        throw new TypeError(
            "Encryption key must be 64 hexadecimal characters.",
        );

    // Copy the supplied key into an immutable native key object for this codec
    const bytes = Buffer.from(encodedKey, "hex");
    if (bytes.length !== KEY_LENGTH_BYTES)
        throw new TypeError(
            "Encryption key must be 64 hexadecimal characters.",
        );

    const legacyKey = createSecretKey(bytes);
    bytes.fill(0);

    // Domain-separate the ChaCha key from AES records already written with the deployment key
    const derived = new Uint8Array(
        hkdfSync("sha512", legacyKey, Buffer.alloc(0), AAD, KEY_LENGTH_BYTES),
    );
    try {
        const currentKey = createSecretKey(derived);
        return Object.freeze({
            encrypt: (text: string) => encryptWithKey(currentKey, text),
            decrypt: (envelope: string) =>
                decryptWithKey(currentKey, legacyKey, envelope),
        });
    } finally {
        derived.fill(0);
    }
};

/**
 * Encrypt UTF-8 text in a versioned ChaCha20-Poly1305 envelope.
 *
 * @param key - The derived key for the current envelope version.
 * @param text - UTF-8 plaintext, which may be empty.
 *
 * @returns The version, nonce, authentication tag and ciphertext.
 *
 * @throws {TypeError} If the plaintext is not a string.
 * @throws {RangeError} If the input exceeds the plaintext limit.
 */
const encryptWithKey = (key: KeyObject, text: string): string => {
    if (typeof text !== "string")
        throw new TypeError("Plaintext must be a string.");

    const plaintextLength = Buffer.byteLength(text, "utf8");
    if (plaintextLength > MAX_PLAINTEXT_BYTES)
        throw new RangeError(
            `Plaintext must not exceed ${MAX_PLAINTEXT_BYTES} UTF-8 bytes.`,
        );

    // Each value receives a new nonce, including when re-encrypting the same text
    const nonce = randomBytes(NONCE_LENGTH_BYTES);
    const cipher = createCipheriv("chacha20-poly1305", key, nonce, {
        authTagLength: AUTH_TAG_LENGTH_BYTES,
    });
    cipher.setAAD(AAD, { plaintextLength });

    const ciphertext = Buffer.concat([
        cipher.update(text, "utf8"),
        cipher.final(),
    ]);
    const authenticationTag = cipher.getAuthTag();

    return [
        ENVELOPE_VERSION,
        nonce.toString("base64url"),
        authenticationTag.toString("base64url"),
        ciphertext.toString("base64url"),
    ].join(".");
};

/**
 * Authenticate a bounded envelope with the key and AAD assigned to its version.
 *
 * @param currentKey - The derived key for the current envelope version.
 * @param legacyKey - The original key for legacy envelopes.
 * @param envelope - The versioned ciphertext to decode.
 *
 * @returns The authenticated UTF-8 plaintext.
 *
 * @throws {DecryptionError} If the envelope is malformed or fails authentication.
 */
const decryptWithKey = (
    currentKey: KeyObject,
    legacyKey: KeyObject,
    envelope: string,
): string => {
    try {
        if (
            typeof envelope !== "string" ||
            envelope.length > MAX_ENVELOPE_LENGTH
        )
            throw new Error("Invalid envelope.");

        // Check the version before decoding the envelope parts
        const parts = envelope.split(".");
        const version = parts[0];
        if (
            parts.length !== 4 ||
            (version !== ENVELOPE_VERSION && version !== LEGACY_VERSION)
        )
            throw new Error("Invalid envelope.");

        const nonce = decodeBase64Url(parts[1]);
        const authenticationTag = decodeBase64Url(parts[2]);
        const ciphertext = decodeBase64Url(parts[3]);

        if (
            nonce.length !== NONCE_LENGTH_BYTES ||
            authenticationTag.length !== AUTH_TAG_LENGTH_BYTES ||
            ciphertext.length > MAX_PLAINTEXT_BYTES
        )
            throw new Error("Invalid envelope.");

        // Authenticate the version and ciphertext with the corresponding cipher and key
        const legacy = version === LEGACY_VERSION;
        const options = { authTagLength: AUTH_TAG_LENGTH_BYTES };
        const decipher = legacy
            ? createDecipheriv("aes-256-gcm", legacyKey, nonce, options)
            : createDecipheriv("chacha20-poly1305", currentKey, nonce, options);
        decipher.setAAD(legacy ? LEGACY_AAD : AAD, {
            plaintextLength: ciphertext.length,
        });
        decipher.setAuthTag(authenticationTag);

        return Buffer.concat([
            decipher.update(ciphertext),
            decipher.final(),
        ]).toString("utf8");
    } catch {
        // Report a single failure without exposing the rejected bytes or cipher details
        throw new DecryptionError();
    }
};

/**
 * Decodes a canonical, unpadded base64url value.
 *
 * @param value - The encoded part of the encryption envelope.
 *
 * @returns The bytes represented by the value.
 *
 * @throws If the value is missing or does not round-trip to the same encoding.
 */
const decodeBase64Url = (value: string | undefined): Buffer => {
    if (value === undefined || !BASE64URL_PATTERN.test(value))
        throw new Error("Invalid base64url value.");

    // Reject aliases the buffer decoder would otherwise accept
    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value)
        throw new Error("Non-canonical base64url value.");

    return decoded;
};
