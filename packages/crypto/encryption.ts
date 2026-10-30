import "server-only";

import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    type KeyObject,
    randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const AUTH_TAG_LENGTH_BYTES = 16;
const ENVELOPE_VERSION = "v1";
const KEY_LENGTH_BYTES = 32;
const NONCE_LENGTH_BYTES = 12;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const HEX_KEY_PATTERN = /^[\dA-Fa-f]{64}$/;
const ADDITIONAL_AUTHENTICATED_DATA = Buffer.from(
    "@repo/crypto:v1:aes-256-gcm",
    "utf8",
);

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
    /** Encrypt UTF-8 text with a fresh nonce in the existing v1 format. */
    readonly encrypt: (text: string) => string;
    /** Authenticate an existing v1 envelope and return its original plaintext. */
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

/** Reject non-canonical encodings before passing their bytes to the cipher. */
const decodeBase64Url = (value: string | undefined): Buffer => {
    if (value === undefined || !BASE64URL_PATTERN.test(value)) {
        throw new Error("Invalid base64url value.");
    }

    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) {
        throw new Error("Non-canonical base64url value.");
    }

    return decoded;
};

/**
 * Encrypt UTF-8 text while preserving the deployed v1 envelope and cipher AAD.
 * Empty strings are supported; oversized input fails before encryption.
 */
const encryptWithKey = (key: KeyObject, text: string): string => {
    if (typeof text !== "string") {
        throw new TypeError("Plaintext must be a string.");
    }

    const plaintextLength = Buffer.byteLength(text, "utf8");
    if (plaintextLength > MAX_PLAINTEXT_BYTES) {
        throw new RangeError(
            `Plaintext must not exceed ${MAX_PLAINTEXT_BYTES} UTF-8 bytes.`,
        );
    }

    // Each value receives a new nonce, including when re-encrypting the same text.
    const nonce = randomBytes(NONCE_LENGTH_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, nonce, {
        authTagLength: AUTH_TAG_LENGTH_BYTES,
    });
    cipher.setAAD(ADDITIONAL_AUTHENTICATED_DATA, { plaintextLength });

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
 * Authenticate a bounded v1 envelope before exposing plaintext.
 * All malformed encodings and authentication failures become DecryptionError.
 */
const decryptWithKey = (key: KeyObject, envelope: string): string => {
    try {
        if (
            typeof envelope !== "string" ||
            envelope.length > MAX_ENVELOPE_LENGTH
        ) {
            throw new Error("Invalid envelope.");
        }

        const parts = envelope.split(".");
        if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
            throw new Error("Invalid envelope.");
        }

        const nonce = decodeBase64Url(parts[1]);
        const authenticationTag = decodeBase64Url(parts[2]);
        const ciphertext = decodeBase64Url(parts[3]);

        if (
            nonce.length !== NONCE_LENGTH_BYTES ||
            authenticationTag.length !== AUTH_TAG_LENGTH_BYTES ||
            ciphertext.length > MAX_PLAINTEXT_BYTES
        ) {
            throw new Error("Invalid envelope.");
        }

        // Keep this fixed AAD identical to previously stored envelopes.
        const decipher = createDecipheriv(ALGORITHM, key, nonce, {
            authTagLength: AUTH_TAG_LENGTH_BYTES,
        });
        decipher.setAAD(ADDITIONAL_AUTHENTICATED_DATA, {
            plaintextLength: ciphertext.length,
        });
        decipher.setAuthTag(authenticationTag);

        return Buffer.concat([
            decipher.update(ciphertext),
            decipher.final(),
        ]).toString("utf8");
    } catch {
        throw new DecryptionError();
    }
};

/**
 * Create independent encryption operations without reading or changing env.
 *
 * Import this subpath (`@repo/crypto/encryption`) when the deployment key may be
 * unavailable or when recovery must use source and destination keys together.
 * The root package retains its existing environment-backed behaviour.
 *
 * @param encodedKey - Exactly 32 bytes encoded as 64 hexadecimal characters.
 * @throws {TypeError} If the key is malformed. The message never contains it.
 */
export const createEncryption = (encodedKey: string): Encryption => {
    if (typeof encodedKey !== "string" || !HEX_KEY_PATTERN.test(encodedKey)) {
        throw new TypeError(
            "Encryption key must be 64 hexadecimal characters.",
        );
    }

    // Copy the supplied key into an immutable native key object for this codec.
    const bytes = Buffer.from(encodedKey, "hex");
    if (bytes.length !== KEY_LENGTH_BYTES) {
        throw new TypeError(
            "Encryption key must be 64 hexadecimal characters.",
        );
    }
    const key = createSecretKey(bytes);
    bytes.fill(0);

    return Object.freeze({
        encrypt: (text: string) => encryptWithKey(key, text),
        decrypt: (envelope: string) => decryptWithKey(key, envelope),
    });
};
