import { createEncryption } from "@repo/crypto/encryption";

/** Seal private JSON with an authenticated purpose assigned to its local file. */
export const createPrivateStateCodec = (
    encryptionKey: () => string,
    purpose: string,
) => ({
    seal: (value: unknown): string =>
        createEncryption(encryptionKey()).encrypt(
            JSON.stringify({ purpose, value }),
        ),
    open: (envelope: string): unknown => {
        const plaintext = createEncryption(encryptionKey()).decrypt(envelope);
        const stored: unknown = JSON.parse(plaintext);
        if (
            typeof stored !== "object" ||
            stored === null ||
            !("purpose" in stored) ||
            stored.purpose !== purpose ||
            !("value" in stored)
        )
            throw new Error("Private state has an invalid purpose");

        return stored.value;
    },
});
