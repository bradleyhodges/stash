import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function key(value = process.env.STASH_INTEGRATION_ENCRYPTION_KEY) {
    if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value))
        throw new Error("notification_encryption_unavailable");
    return Buffer.from(value, "base64");
}
export function encryptionReady() {
    try {
        key();
        return true;
    } catch {
        return false;
    }
}
/** Authenticated purpose binding prevents credentials being moved between providers or owners. */
export function seal(value: string, purpose: string, secret?: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(secret), iv);
    cipher.setAAD(Buffer.from(`stash:notifications:${purpose}`));
    const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return `v1:${Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64")}`;
}
export function unseal(value: string, purpose: string, secret?: string) {
    if (!value.startsWith("v1:") || value.length > 6000)
        throw new Error("notification_credential_invalid");
    const bytes = Buffer.from(value.slice(3), "base64");
    if (bytes.length < 29) throw new Error("notification_credential_invalid");
    const cipher = createDecipheriv(
        "aes-256-gcm",
        key(secret),
        bytes.subarray(0, 12),
    );
    cipher.setAAD(Buffer.from(`stash:notifications:${purpose}`));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([
        cipher.update(bytes.subarray(28)),
        cipher.final(),
    ]).toString("utf8");
}
