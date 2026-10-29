import "server-only";

import { decrypt, encrypt } from "@repo/crypto";

export function encryptionReady() {
    return /^[\dA-Fa-f]{64}$/.test(process.env.STASH_ENCRYPTION_KEY ?? "");
}
/** Authenticate the owner and provider inside the shared encryption envelope. */
export function seal(value: string, purpose: string) {
    return encrypt(
        JSON.stringify({ purpose: `stash:notifications:${purpose}`, value }),
    );
}
/** Read shared ciphertext; invalid or swapped values fail closed. */
export function unseal(value: string, purpose: string) {
    try {
        const decoded: unknown = JSON.parse(decrypt(value));
        if (
            typeof decoded !== "object" ||
            decoded === null ||
            !("purpose" in decoded) ||
            decoded.purpose !== `stash:notifications:${purpose}` ||
            !("value" in decoded) ||
            typeof decoded.value !== "string"
        )
            throw new Error("Invalid purpose");

        return decoded.value;
    } catch {
        throw new Error("notification_credential_invalid");
    }
}
