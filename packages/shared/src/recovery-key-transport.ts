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

export const credentialRecipient = recoveryKeyExportRequest.extend({
    recipientId: z.uuid(),
});

export const credentialEnvelope = recoveryKeyExportResponse.extend({
    recipientId: z.uuid(),
});

// Older databases may contain credentials that predate the current setup field limits.
export const signInPlaintextLimit = 49_152;
const signInCiphertextLimit = Math.ceil(((signInPlaintextLimit + 16) * 4) / 3);
export const signInEnvelope = credentialEnvelope.extend({
    ciphertext: z.base64url().min(24).max(signInCiphertextLimit),
});
export const signInEnvelopeBodyLimit = signInCiphertextLimit + 2304;

export const setupCredentialRequest = z.strictObject({
    operation: z.enum(["provision", "redbark"]),
});

export type SetupCredentialOperation = z.infer<
    typeof setupCredentialRequest
>["operation"];

// Retain the JSON size limits from setup before accounting for the tag and envelope.
export const setupCredentialPlaintextLimit = {
    provision: 49_152,
    redbark: 16_384,
} as const;

const setupCiphertextLimit = (operation: SetupCredentialOperation): number =>
    Math.ceil(((setupCredentialPlaintextLimit[operation] + 16) * 4) / 3);

/** Include the encapsulation, recipient identifier and JSON framing in the wire limit. */
export const setupCredentialBodyLimit = (
    operation: SetupCredentialOperation,
): number => setupCiphertextLimit(operation) + 2304;

const setupEnvelope = (operation: SetupCredentialOperation) =>
    credentialEnvelope.extend({
        ciphertext: z.base64url().min(24).max(setupCiphertextLimit(operation)),
    });

export const setupCredentialEnvelope = {
    provision: setupEnvelope("provision"),
    redbark: setupEnvelope("redbark"),
};

/** Encode larger setup ciphertexts without exceeding a browser's argument limit. */
const encode = (bytes: ArrayBuffer): string => {
    const data = new Uint8Array(bytes);
    let binary = "";
    for (let offset = 0; offset < data.length; offset += 8192)
        binary += String.fromCharCode(...data.subarray(offset, offset + 8192));
    return btoa(binary)
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");
};

const decode = (value: string): Uint8Array =>
    Uint8Array.from(
        atob(value.replaceAll("-", "+").replaceAll("_", "/")),
        (char) => char.charCodeAt(0),
    );

export type CredentialPurpose =
    | "recovery-start"
    | "pro-activation"
    | "sign-in"
    | "stripe-connect"
    | "instance-settings"
    | "notification-settings"
    | "admin-notification-settings"
    | `setup-${SetupCredentialOperation}`;

// Settings patches retain their existing 16 KiB application limit.
export const settingsCredentialPlaintextLimit = 16_384;
const settingsCredentialCiphertextLimit = Math.ceil(
    ((settingsCredentialPlaintextLimit + 16) * 4) / 3,
);
export const settingsCredentialBodyLimit =
    settingsCredentialCiphertextLimit + 2304;
export const settingsCredentialEnvelope = credentialEnvelope.extend({
    ciphertext: z.base64url().min(24).max(settingsCredentialCiphertextLimit),
});

/** Bind the HPKE context to the operation and recipient that issued it. */
const credentialInfo = (purpose: CredentialPurpose, recipientId: string) =>
    encoder.encode(`stash:${purpose}:v1:${recipientId}`);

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

/** Advertise a fresh server key for one credential submission. */
export const createCredentialRecipient = async (
    purpose: CredentialPurpose,
    recipientId: string,
) => {
    const { publicKey, open } = await createRecipient(
        credentialInfo(purpose, recipientId),
    );
    return { recipient: { version: 1 as const, publicKey, recipientId }, open };
};

/** Seal credentials to a recipient for the intended operation. */
export const sealCredentials = async (
    purpose: CredentialPurpose,
    { publicKey, recipientId }: z.infer<typeof credentialRecipient>,
    input: unknown,
) => {
    const seal = await createSender(
        publicKey,
        credentialInfo(purpose, recipientId),
    );
    return { ...(await seal(input)), recipientId };
};

export const recoveryStartRecipient = credentialRecipient;
export const recoveryStartEnvelope = credentialEnvelope;

/** Prepare a recipient for a local or Stash Pro restore. */
export const createRecoveryStartRecipient = (recipientId: string) =>
    createCredentialRecipient("recovery-start", recipientId);

/** Seal a local or Stash Pro restore submission. */
export const sealRecoveryStart = (
    recipient: z.infer<typeof credentialRecipient>,
    input: unknown,
) => sealCredentials("recovery-start", recipient, input);
