import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const prefix = "stash:v1:";
export const isRestrictedKey = (value: string): boolean =>
    /^rk_(live|test)_[A-Za-z0-9]{16,300}$/.test(value);

function encryptionKey(value = process.env.STASH_INTEGRATION_ENCRYPTION_KEY) {
    if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value))
        throw new Error("integration_encryption_not_configured");
    const key = Buffer.from(value, "base64");
    if (key.length !== 32)
        throw new Error("integration_encryption_not_configured");
    return key;
}

/** Account-owner binding prevents moving an encrypted credential between users. */
export function encryptStripeKey(
    secret: string,
    owner: string,
    key?: string,
): string {
    if (!isRestrictedKey(secret)) throw new Error("restricted_key_required");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey(key), iv);
    cipher.setAAD(Buffer.from(`stash:stripe:${owner}`));
    const encrypted = Buffer.concat([
        cipher.update(secret, "utf8"),
        cipher.final(),
    ]);
    return (
        prefix +
        Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64")
    );
}

/** Only provisioning accepts legacy plaintext; sync always requires an authenticated envelope. */
export function decryptStripeKey(
    envelope: string,
    owner: string,
    key?: string,
): string {
    if (!envelope.startsWith(prefix) || envelope.length > 1024)
        throw new Error("invalid_credential_envelope");
    const bytes = Buffer.from(envelope.slice(prefix.length), "base64");
    if (bytes.length < 29) throw new Error("invalid_credential_envelope");
    const cipher = createDecipheriv(
        "aes-256-gcm",
        encryptionKey(key),
        bytes.subarray(0, 12),
    );
    cipher.setAAD(Buffer.from(`stash:stripe:${owner}`));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const secret = Buffer.concat([
        cipher.update(bytes.subarray(28)),
        cipher.final(),
    ]).toString("utf8");
    if (!isRestrictedKey(secret))
        throw new Error("invalid_credential_envelope");
    return secret;
}

export function stripeEncryptionReady(): boolean {
    try {
        encryptionKey();
        return true;
    } catch {
        return false;
    }
}
