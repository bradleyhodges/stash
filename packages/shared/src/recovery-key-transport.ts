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
const decoder = new TextDecoder("utf-8", { fatal: true });
const exportInfo = encoder.encode("stash:recovery-key-export:v1");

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

export const recoveryStartRecipient = recoveryKeyExportRequest.extend({
    recipientId: z.uuid(),
});

export const recoveryStartEnvelope = recoveryKeyExportResponse.extend({
    recipientId: z.uuid(),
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

/** Bind the HPKE context to the operation and recipient that issued it. */
const restoreInfo = (recipientId: string) =>
    encoder.encode(`stash:recovery-start:v1:${recipientId}`);

/** Encapsulate before the caller reads or serializes any recovery credentials. */
const createSender = async <T>(publicKey: string, info: Uint8Array) => {
    const recipientPublicKey = await kem.deserializePublicKey(
        decode(publicKey),
    );
    const sender = await suite.createSenderContext({
        info,
        recipientPublicKey,
    });

    return async (value: T) => {
        const plaintext = encoder.encode(JSON.stringify(value));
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

/** Keep the generated private key in memory and clear the decoded byte buffer after use. */
const createRecipient = async (info: Uint8Array) => {
    const { publicKey, privateKey } = await kem.generateKeyPair();

    return {
        publicKey: encode(await kem.serializePublicKey(publicKey)),
        open: async ({
            encapsulation,
            ciphertext,
        }: z.infer<typeof recoveryKeyExportResponse>): Promise<unknown> => {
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
                return JSON.parse(decoder.decode(plaintext));
            } finally {
                plaintext.fill(0);
            }
        },
    };
};

/** Seal the instance recovery key to the browser that requested its export. */
export const createRecoveryKeySender = (publicKey: string) =>
    createSender<z.infer<typeof recoveryKeyFile>>(publicKey, exportInfo);

/** Keep the private key in memory for a single download and validate the decrypted file. */
export const createRecoveryKeyRecipient = async () => {
    const recipient = await createRecipient(exportInfo);

    return {
        request: { version: 1 as const, publicKey: recipient.publicKey },
        open: async (response: unknown) =>
            recoveryKeyFile.parse(
                await recipient.open(recoveryKeyExportResponse.parse(response)),
            ),
    };
};

/** Advertise the public half of a fresh server key for one restore submission. */
export const createRecoveryStartRecipient = async (recipientId: string) => {
    const { publicKey, open } = await createRecipient(restoreInfo(recipientId));
    return { recipient: { version: 1 as const, publicKey, recipientId }, open };
};

/** Seal the restore input to the server's single-use recipient before sending it. */
export const sealRecoveryStart = async (
    { publicKey, recipientId }: z.infer<typeof recoveryStartRecipient>,
    input: unknown,
) => {
    const seal = await createSender(publicKey, restoreInfo(recipientId));
    return { ...(await seal(input)), recipientId };
};
