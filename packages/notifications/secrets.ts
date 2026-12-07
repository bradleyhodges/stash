import "server-only";

import { decrypt, encrypt } from "@repo/crypto";

const NOTIFICATION_PURPOSE_PREFIX = "stash:notifications:";

/** Checks whether the shared encryption key is configured in its expected form. */
export const encryptionReady = (): boolean =>
    /^[\dA-Fa-f]{64}$/.test(process.env.STASH_ENCRYPTION_KEY ?? "");

/** Binds the credential to its provider and owner inside the encryption envelope. */
export const seal = (value: string, purpose: string): string =>
    encrypt(
        JSON.stringify({
            purpose: NOTIFICATION_PURPOSE_PREFIX + purpose,
            value,
        }),
    );

/**
 * Restores a credential sealed for the supplied provider and owner.
 *
 * @param value - The stored ciphertext.
 * @param purpose - The provider and owner binding used at encryption.
 *
 * @returns The decrypted credential.
 *
 * @throws {Error} If decryption, parsing or purpose verification fails.
 */
export const unseal = (value: string, purpose: string): string => {
    try {
        const decoded: unknown = JSON.parse(decrypt(value));

        // A valid envelope from a different provider or owner cannot be reused
        if (
            typeof decoded !== "object" ||
            decoded === null ||
            !("purpose" in decoded) ||
            decoded.purpose !== NOTIFICATION_PURPOSE_PREFIX + purpose ||
            !("value" in decoded) ||
            typeof decoded.value !== "string"
        )
            throw new Error("Invalid purpose");

        return decoded.value;
    } catch {
        throw new Error("notification_credential_invalid");
    }
};
