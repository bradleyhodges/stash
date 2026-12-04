import { Chacha20Poly1305 } from "@hpke/chacha20poly1305";
import { CipherSuite, HkdfSha512 } from "@hpke/core";
import { MlKem1024 } from "@hpke/ml-kem";
import { z } from "zod";

import { recoveryKeyFile } from "./backup-integrity.ts";

const kem = new MlKem1024();
const suite = new CipherSuite({
    kem,
    kdf: new HkdfSha512(),
    aead: new Chacha20Poly1305(),
});
const encoder = new TextEncoder();
const info = encoder.encode("stash:recovery-key-export:v1");

// ML-KEM-1024 public keys and encapsulations are both 1,568 bytes.
const kemValue = z.base64url().length(2091);
export const recoveryKeyExportRequest = z.strictObject({
    version: z.literal(1),
    publicKey: kemValue,
});

const recoveryKeyExportResponse = z.strictObject({
    version: z.literal(1),
    encapsulation: kemValue,
    ciphertext: z.base64url().min(24).max(512),
});

const encode = (bytes: ArrayBuffer): string =>
    btoa(String.fromCharCode(...new Uint8Array(bytes)))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");

const decode = (value: string): Uint8Array =>
    Uint8Array.from(
        atob(value.replaceAll("-", "+").replaceAll("_", "/")),
        (char) => char.charCodeAt(0),
    );

/** Encapsulate to the supplied public key before reading the instance recovery key. */
export const createRecoveryKeySender = async (publicKey: string) => {
    const recipientPublicKey = await kem.deserializePublicKey(
        decode(publicKey),
    );
    const sender = await suite.createSenderContext({
        info,
        recipientPublicKey,
    });

    return async (key: z.infer<typeof recoveryKeyFile>) => {
        const plaintext = encoder.encode(JSON.stringify(key));
        try {
            return {
                version: 1 as const,
                encapsulation: encode(sender.enc),
                ciphertext: encode(await sender.seal(plaintext)),
            };
        } finally {
            plaintext.fill(0);
        }
    };
};

/** Keep the private key in memory for a single download and validate the decrypted file. */
export const createRecoveryKeyRecipient = async () => {
    const { publicKey, privateKey } = await kem.generateKeyPair();

    return {
        request: {
            version: 1 as const,
            publicKey: encode(await kem.serializePublicKey(publicKey)),
        },
        open: async (response: unknown) => {
            const { encapsulation, ciphertext } =
                recoveryKeyExportResponse.parse(response);
            const plaintext = new Uint8Array(
                await suite.open(
                    {
                        recipientKey: privateKey,
                        enc: decode(encapsulation),
                        info,
                    },
                    decode(ciphertext),
                ),
            );
            try {
                return recoveryKeyFile.parse(
                    JSON.parse(
                        new TextDecoder("utf-8", { fatal: true }).decode(
                            plaintext,
                        ),
                    ),
                );
            } finally {
                plaintext.fill(0);
            }
        },
    };
};
