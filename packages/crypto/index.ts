import "server-only";

import { createEncryption } from "./encryption";
import { keys } from "./keys";

export { DecryptionError, MAX_PLAINTEXT_BYTES } from "./encryption";

// Validate and bind the deployment key at import time for the default codec
const DEPLOYMENT_ENCRYPTION = createEncryption(keys().STASH_ENCRYPTION_KEY);

/**
 * Encrypts UTF-8 text with the deployment key in a versioned v2 envelope.
 *
 * A fresh nonce is generated for every call, including empty plaintext.
 *
 * @param text - The plaintext to encrypt.
 *
 * @returns The authenticated encryption envelope.
 *
 * @throws {TypeError} If the plaintext is not a string.
 * @throws {RangeError} If its UTF-8 size exceeds MAX_PLAINTEXT_BYTES.
 */
export const encrypt = DEPLOYMENT_ENCRYPTION.encrypt;

/**
 * Authenticates and decrypts a current or legacy envelope using the deployment key.
 *
 * @param envelope - The versioned ciphertext to authenticate and decrypt.
 *
 * @returns The original UTF-8 plaintext.
 *
 * @throws {DecryptionError} For malformed, oversized, unsupported, tampered,
 * or wrong-key input, without exposing underlying cryptographic diagnostics.
 */
export const decrypt = DEPLOYMENT_ENCRYPTION.decrypt;
