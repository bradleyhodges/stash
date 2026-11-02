import "server-only";

import { decrypt, encrypt } from "@repo/crypto";

export const isRestrictedKey = (value: string): boolean =>
    /^rk_(live|test)_[A-Za-z0-9]{16,300}$/.test(value);

/** Account-owner binding prevents moving an encrypted credential between users. */
export function encryptStripeKey(secret: string, owner: string): string {
    if (!isRestrictedKey(secret)) throw new Error("restricted_key_required");

    return encrypt(
        JSON.stringify({ purpose: `stash:stripe:${owner}`, value: secret }),
    );
}

/** Runtime reads accept only authenticated credentials converted by the migration. */
export function decryptStripeKey(envelope: string, owner: string): string {
    try {
        if (envelope.length > 2048) throw new Error("Invalid envelope");
        const payload: unknown = JSON.parse(decrypt(envelope));
        if (
            typeof payload !== "object" ||
            payload === null ||
            !("purpose" in payload) ||
            payload.purpose !== `stash:stripe:${owner}` ||
            !("value" in payload) ||
            typeof payload.value !== "string" ||
            !isRestrictedKey(payload.value)
        )
            throw new Error("Invalid credential");

        return payload.value;
    } catch {
        throw new Error("invalid_credential_envelope");
    }
}

/** Report whether the deployment has the shared encryption key configured. */
export function stripeEncryptionReady(): boolean {
    return /^[\da-fA-F]{64}$/.test(process.env.STASH_ENCRYPTION_KEY ?? "");
}
