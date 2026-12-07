import "server-only";

import type { Encryption } from "@repo/crypto/encryption";
import {
    type SecretConfigKey,
    secretConfigKeys,
} from "../instance-config/schema";

const CONFIGURATION_SECRET_KEYS = new Set<string>(secretConfigKeys);

/** The stored field and row owner whose authenticated purpose must match. */
export type CredentialLocation =
    | { kind: "instance-config"; key: SecretConfigKey }
    | { kind: "stripe" | "discord" | "push"; user: string };

/** Pure value transformation; persistence and transactions belong to its caller. */
export type CredentialRekeyer = (
    value: string | null,
    location: CredentialLocation,
) => string | null;

/** Authentication, ownership, and malformed input failures share a safe code. */
export class CredentialRekeyError extends Error {
    readonly code = "credential_rekey_failed";

    /** Do not retain the decrypted value, owner, keys, or underlying cause. */
    constructor() {
        super("Stored credential could not be rekeyed.");
        this.name = "CredentialRekeyError";
    }
}

/**
 * Build a pure, fail-closed transformation for current encrypted database values.
 *
 * Both codecs must come from explicit keys. This helper has no database, env,
 * logging, or global-key side effects. It authenticates the existing purpose
 * and string value, then reseals the exact original JSON plaintext without
 * parsing and serializing its contents again. Provider-specific validation
 * remains the responsibility of normal application reads.
 *
 * Null and empty database values remain unchanged. Plaintext credentials and
 * historical encryption formats are rejected; trusted schema migrations must
 * convert those separately before a recovery flow uses this helper.
 *
 * @throws {CredentialRekeyError} If a value cannot be authenticated for its
 * expected field/owner or encrypted using the destination codec.
 */
export const createCredentialRekeyer = (
    source: Encryption,
    destination: Encryption,
): CredentialRekeyer => {
    return (
        value: string | null,
        location: CredentialLocation,
    ): string | null => {
        try {
            const purpose = credentialPurpose(location);
            if (value === null || value === "") return value;

            // Authenticate before interpreting any stored credential or owner binding
            const plaintext = source.decrypt(value);
            const payload: unknown = JSON.parse(plaintext);
            if (
                typeof payload !== "object" ||
                payload === null ||
                Array.isArray(payload) ||
                !("purpose" in payload) ||
                payload.purpose !== purpose ||
                !("value" in payload) ||
                typeof payload.value !== "string"
            )
                throw new CredentialRekeyError();

            // Preserve all authenticated text, including whitespace and nested JSON values
            return destination.encrypt(plaintext);
        } catch {
            throw new CredentialRekeyError();
        }
    };
};

/**
 * Derive the existing authenticated JSON purpose from a known column and owner.
 * Push credentials bind to the row's user, never its subscription identifier.
 */
const credentialPurpose = (location: CredentialLocation): string => {
    if (location.kind === "instance-config") {
        if (!CONFIGURATION_SECRET_KEYS.has(location.key))
            throw new CredentialRekeyError();

        return `instance-config:${location.key}`;
    }

    if (typeof location.user !== "string" || location.user.length === 0)
        throw new CredentialRekeyError();

    switch (location.kind) {
        case "stripe":
            return `stash:stripe:${location.user}`;
        case "discord":
        case "push":
            return `stash:notifications:${location.kind}:${location.user}`;
        default:
            throw new CredentialRekeyError();
    }
};
