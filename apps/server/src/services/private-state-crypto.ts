import { createEncryption } from "@repo/crypto/encryption";

interface PrivateStateCodec {
    seal: (value: unknown) => string;
    open: (envelope: string) => unknown;
}

/**
 * Binds encrypted local JSON to the storage purpose assigned to its file.
 *
 * @param encryptionKey - Reads the current instance key at the time of use.
 * @param purpose - The purpose that the decrypted state must carry.
 *
 * @returns A codec that accepts only envelopes with the expected purpose.
 */
export const createPrivateStateCodec = (
    encryptionKey: () => string,
    purpose: string,
): PrivateStateCodec => ({
    seal: (value: unknown): string =>
        createEncryption(encryptionKey()).encrypt(
            JSON.stringify({ purpose, value }),
        ),
    open: (envelope: string): unknown => {
        const plaintext = createEncryption(encryptionKey()).decrypt(envelope);
        const stored: unknown = JSON.parse(plaintext);

        // Authenticate the file purpose before handing the payload to its caller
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
