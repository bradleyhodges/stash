import "server-only";

import { decrypt, encrypt } from "@repo/crypto";

const RESTRICTED_KEY_PATTERN = /^rk_(live|test)_[A-Za-z0-9]{16,300}$/;
const MAX_STRIPE_ENVELOPE_LENGTH = 2_048;
const INSTANCE_ENCRYPTION_KEY_PATTERN = /^[\da-fA-F]{64}$/;

/** Accept Stripe restricted keys in live or test mode. */
export const isRestrictedKey = (value: string): boolean =>
    RESTRICTED_KEY_PATTERN.test(value);

/** Encrypt a restricted Stripe key in an envelope bound to the owner. */
export const encryptStripeKey = (secret: string, owner: string): string => {
    if (!isRestrictedKey(secret)) throw new Error("restricted_key_required");

    return encrypt(
        JSON.stringify({ purpose: `stash:stripe:${owner}`, value: secret }),
    );
};

/** Decrypt a bounded envelope and verify its owner and restricted-key format. */
export const decryptStripeKey = (envelope: string, owner: string): string => {
    try {
        if (envelope.length > MAX_STRIPE_ENVELOPE_LENGTH)
            throw new Error("Invalid envelope");
        const payload: unknown = JSON.parse(decrypt(envelope));

        // Require the authenticated envelope format created by the credential migration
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
};

/** Report whether the instance has a correctly formatted encryption key. */
export const stripeEncryptionReady = (): boolean => {
    return INSTANCE_ENCRYPTION_KEY_PATTERN.test(
        process.env.STASH_ENCRYPTION_KEY ?? "",
    );
};
