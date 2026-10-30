import "server-only";

import { createEncryption } from "./encryption";
import { keys } from "./keys";

export { DecryptionError, MAX_PLAINTEXT_BYTES } from "./encryption";

// Preserve eager validation and the import-time deployment key for existing callers.
const encryption = createEncryption(keys().STASH_ENCRYPTION_KEY);

/**
 * Encrypt UTF-8 text with the deployment key in a versioned v1 envelope.
 * A fresh nonce is generated for every call, including empty plaintext.
 *
 * @throws {TypeError} If the plaintext is not a string.
 * @throws {RangeError} If its UTF-8 size exceeds MAX_PLAINTEXT_BYTES.
 */
export const encrypt = encryption.encrypt;

/**
 * Authenticate and decrypt a v1 envelope using the import-time deployment key.
 *
 * @throws {DecryptionError} For malformed, oversized, unsupported, tampered,
 * or wrong-key input, without exposing underlying cryptographic diagnostics.
 */
export const decrypt = encryption.decrypt;
