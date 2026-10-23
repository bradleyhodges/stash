import "server-only";

import {
    createCipheriv,
    createDecipheriv,
    createSecretKey,
    randomBytes,
    type KeyObject,
} from "node:crypto";
import { keys } from "./keys";

const ALGORITHM = "aes-256-gcm";
const AUTH_TAG_LENGTH_BYTES = 16;
const ENVELOPE_VERSION = "v1";
const KEY_LENGTH_BYTES = 32;
const NONCE_LENGTH_BYTES = 12;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;
const ADDITIONAL_AUTHENTICATED_DATA = Buffer.from(
    "@repo/crypto:v1:aes-256-gcm",
    "utf8",
);

/**
 * The largest UTF-8 plaintext accepted by {@link encrypt}, in bytes.
 *
 * The limit bounds CPU and memory use when this utility handles untrusted
 * input. Large files should use a streaming encryption API instead.
 */
export const MAX_PLAINTEXT_BYTES = 1024 * 1024;

const MAX_ENVELOPE_LENGTH =
    ENVELOPE_VERSION.length +
    3 +
    base64UrlLength(NONCE_LENGTH_BYTES) +
    base64UrlLength(AUTH_TAG_LENGTH_BYTES) +
    base64UrlLength(MAX_PLAINTEXT_BYTES);

const ENCRYPTION_KEY = loadEncryptionKey();

/**
 * Error thrown when an encrypted envelope is malformed, corrupted, created
 * with another key, or fails authentication.
 *
 * A single error type deliberately avoids revealing which validation step
 * failed. Callers can use `instanceof DecryptionError` without inspecting
 * cryptographic error messages.
 */
export class DecryptionError extends Error {
    /**
     * Creates a decryption failure with a stable, non-sensitive message.
     */
    constructor() {
        super("Ciphertext is invalid or failed authentication.");
        this.name = "DecryptionError";
    }
}

/**
 * Encrypts a UTF-8 string in a versioned, authenticated envelope.
 *
 * AES-256-GCM provides confidentiality and detects modification. A fresh
 * 96-bit nonce is generated for every invocation, so encrypting the same text
 * repeatedly produces different output.
 *
 * @param text - UTF-8 text to encrypt. Empty strings are supported.
 * @returns A URL-safe `v1.<nonce>.<tag>.<ciphertext>` envelope.
 * @throws {TypeError} If `text` is not a string.
 * @throws {RangeError} If the UTF-8 representation exceeds
 * {@link MAX_PLAINTEXT_BYTES}.
 */
export function encrypt(text: string): string {
    if (typeof text !== "string") {
        throw new TypeError("Plaintext must be a string.");
    }

    const plaintextLength = Buffer.byteLength(text, "utf8");
    if (plaintextLength > MAX_PLAINTEXT_BYTES) {
        throw new RangeError(
            `Plaintext must not exceed ${MAX_PLAINTEXT_BYTES} UTF-8 bytes.`,
        );
    }

    const nonce = randomBytes(NONCE_LENGTH_BYTES);
    const cipher = createCipheriv(ALGORITHM, ENCRYPTION_KEY, nonce, {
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
}

/**
 * Decrypts and authenticates an envelope produced by {@link encrypt}.
 *
 * Treat every {@link DecryptionError} as an invalid value. The function uses
 * one failure type for malformed, tampered, and wrong-key input so callers do
 * not accidentally expose a decryption oracle.
 *
 * @param envelope - A versioned encrypted envelope.
 * @returns The original UTF-8 plaintext.
 * @throws {DecryptionError} If the envelope is malformed, too large,
 * unsupported, or fails authentication.
 */
export function decrypt(envelope: string): string {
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

        const decipher = createDecipheriv(
            ALGORITHM,
            ENCRYPTION_KEY,
            nonce,
            {
                authTagLength: AUTH_TAG_LENGTH_BYTES,
            },
        );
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
}

function base64UrlLength(byteLength: number): number {
    return Math.ceil((byteLength * 4) / 3);
}

function decodeBase64Url(value: string | undefined): Buffer {
    if (value === undefined || !BASE64URL_PATTERN.test(value)) {
        throw new Error("Invalid base64url value.");
    }

    const decoded = Buffer.from(value, "base64url");
    if (decoded.toString("base64url") !== value) {
        throw new Error("Non-canonical base64url value.");
    }

    return decoded;
}

function loadEncryptionKey(): KeyObject {
    const encodedKey = keys().STASH_ENCRYPTION_KEY;
    const key = Buffer.from(encodedKey, "hex");

    if (
        encodedKey.length !== KEY_LENGTH_BYTES * 2 ||
        key.length !== KEY_LENGTH_BYTES
    ) {
        throw new Error(
            "STASH_ENCRYPTION_KEY must be a 64-character hexadecimal key.",
        );
    }

    return createSecretKey(key);
}
