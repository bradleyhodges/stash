import { Chacha20Poly1305 } from "@hpke/chacha20poly1305";
import { CipherSuite, HkdfSha512 } from "@hpke/core";
import { MlKem1024 } from "@hpke/ml-kem";
import { z } from "zod";
import { recoveryKeyFile } from "./backup-integrity.ts";

export {
    SETTINGS_BODY_LIMIT as settingsCredentialBodyLimit,
    SETTINGS_PLAINTEXT_LIMIT as settingsCredentialPlaintextLimit,
    SETUP_PLAINTEXT_LIMITS as setupCredentialPlaintextLimit,
    SIGN_IN_BODY_LIMIT as signInEnvelopeBodyLimit,
    SIGN_IN_PLAINTEXT_LIMIT as signInPlaintextLimit,
};

const AEAD_TAG_BYTES = 16;
const ENVELOPE_OVERHEAD_BYTES = 2304;
const BASE64_CHUNK_BYTES = 8192;

// Older databases may contain credentials that predate the current setup field limits
const SIGN_IN_PLAINTEXT_LIMIT = 49_152;
const SIGN_IN_CIPHERTEXT_LIMIT = Math.ceil(
    ((SIGN_IN_PLAINTEXT_LIMIT + AEAD_TAG_BYTES) * 4) / 3,
);
const SIGN_IN_BODY_LIMIT = SIGN_IN_CIPHERTEXT_LIMIT + ENVELOPE_OVERHEAD_BYTES;

// These limits mirror the setup JSON limits before adding the tag and envelope
const SETUP_PLAINTEXT_LIMITS = {
    provision: 49_152,
    redbark: 16_384,
} as const;

const SETTINGS_PLAINTEXT_LIMIT = 16_384;
const SETTINGS_CIPHERTEXT_LIMIT = Math.ceil(
    ((SETTINGS_PLAINTEXT_LIMIT + AEAD_TAG_BYTES) * 4) / 3,
);
const SETTINGS_BODY_LIMIT = SETTINGS_CIPHERTEXT_LIMIT + ENVELOPE_OVERHEAD_BYTES;

const kem = new MlKem1024();

const suite = new CipherSuite({
    kem,
    kdf: new HkdfSha512(),
    aead: new Chacha20Poly1305(),
});

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const EXPORT_INFO = encoder.encode("stash:recovery-key-export:v1");

// ML-KEM-1024 public keys and encapsulations are both 1,568 bytes before encoding
const kemValueSchema = z.base64url().length(2091);

export const recoveryKeyExportRequest = z.strictObject({
    version: z.literal(1),
    publicKey: kemValueSchema,
});

const recoveryKeyExportResponse = z.strictObject({
    version: z.literal(1),
    encapsulation: kemValueSchema,
    ciphertext: z.base64url().min(24).max(512),
});

export const credentialRecipient = recoveryKeyExportRequest.extend({
    recipientId: z.uuid(),
});

export const credentialEnvelope = recoveryKeyExportResponse.extend({
    recipientId: z.uuid(),
});

export const signInEnvelope = credentialEnvelope.extend({
    ciphertext: z.base64url().min(24).max(SIGN_IN_CIPHERTEXT_LIMIT),
});

export const settingsCredentialEnvelope = credentialEnvelope.extend({
    ciphertext: z.base64url().min(24).max(SETTINGS_CIPHERTEXT_LIMIT),
});

export const setupCredentialRequest = z.strictObject({
    operation: z.enum(["provision", "redbark"]),
});

export type SetupCredentialOperation = z.infer<
    typeof setupCredentialRequest
>["operation"];

const setupCiphertextLimit = (operation: SetupCredentialOperation): number =>
    Math.ceil(((SETUP_PLAINTEXT_LIMITS[operation] + AEAD_TAG_BYTES) * 4) / 3);

/**
 * Bounds the sealed request body for the chosen setup operation.
 *
 * @param operation - The setup action whose plaintext limit applies.
 *
 * @returns The byte allowance including the encapsulation, recipient identifier and JSON framing.
 */
export const setupCredentialBodyLimit = (
    operation: SetupCredentialOperation,
): number => setupCiphertextLimit(operation) + ENVELOPE_OVERHEAD_BYTES;

const setupEnvelope = (
    operation: SetupCredentialOperation,
): typeof credentialEnvelope =>
    credentialEnvelope.extend({
        ciphertext: z.base64url().min(24).max(setupCiphertextLimit(operation)),
    });

export const setupCredentialEnvelope = {
    provision: setupEnvelope("provision"),
    redbark: setupEnvelope("redbark"),
};

/**
 * Encodes ciphertext or key bytes as unpadded base64url.
 *
 * @param bytes - The bytes to encode for transport.
 *
 * @returns The string representation accepted by the transport schemas.
 */
const encode = (bytes: ArrayBuffer): string => {
    // Convert in chunks so larger setup payloads stay within browser argument limits
    const data = new Uint8Array(bytes);
    let binary = "";
    for (let offset = 0; offset < data.length; offset += BASE64_CHUNK_BYTES)
        binary += String.fromCharCode(
            ...data.subarray(offset, offset + BASE64_CHUNK_BYTES),
        );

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

/**
 * Binds the HPKE context to the operation and recipient that issued it.
 *
 * @param purpose - The credential operation.
 * @param recipientId - The recipient identifier shared by both ends.
 *
 * @returns The encoded context binding used when sealing and opening.
 */
const credentialInfo = (
    purpose: CredentialPurpose,
    recipientId: string,
): Uint8Array => encoder.encode(`stash:${purpose}:v1:${recipientId}`);

type RecoveryEnvelope = z.infer<typeof recoveryKeyExportResponse>;

type Seal<T> = (value: T) => Promise<RecoveryEnvelope>;

/**
 * Establishes a sender context before the caller reads or serializes its credentials.
 *
 * @param publicKey - The recipient's base64url-encoded public key.
 * @param info - The context binding agreed with the recipient.
 *
 * @returns The function that serializes and seals the protected value.
 */
const createSender = async <T>(
    publicKey: string,
    info: Uint8Array,
): Promise<Seal<T>> => {
    const recipientPublicKey = await kem.deserializePublicKey(
        decode(publicKey),
    );
    const sender = await suite.createSenderContext({
        info,
        recipientPublicKey,
    });

    return async (value: T): Promise<RecoveryEnvelope> => {
        const plaintext = encoder.encode(JSON.stringify(value));
        try {
            return {
                version: 1 as const,
                encapsulation: encode(sender.enc),
                ciphertext: encode(await sender.seal(plaintext)),
            };
        } finally {
            // Clear the plaintext bytes whether sealing succeeds or fails
            plaintext.fill(0);
        }
    };
};

interface RecipientContext {
    publicKey: string;
    open: (envelope: RecoveryEnvelope) => Promise<unknown>;
}

/**
 * Creates a recipient context with a private key retained in memory.
 *
 * @param info - The context binding agreed with the sender.
 *
 * @returns The encoded public key and a reader that decrypts and parses a submitted envelope.
 */
const createRecipient = async (info: Uint8Array): Promise<RecipientContext> => {
    const { publicKey, privateKey } = await kem.generateKeyPair();

    return {
        publicKey: encode(await kem.serializePublicKey(publicKey)),
        open: async ({
            encapsulation,
            ciphertext,
        }: RecoveryEnvelope): Promise<unknown> => {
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
                // Release the raw bytes after attempting to decode the decrypted JSON
                plaintext.fill(0);
            }
        },
    };
};

type RecoveryKeyFile = z.infer<typeof recoveryKeyFile>;

/**
 * Prepares to seal the instance recovery key for the browser that requested it.
 *
 * @param publicKey - The encoded public key from the export request.
 *
 * @returns A function that seals the validated recovery-key file.
 */
export const createRecoveryKeySender = (
    publicKey: string,
): Promise<Seal<RecoveryKeyFile>> =>
    createSender<RecoveryKeyFile>(publicKey, EXPORT_INFO);

/**
 * Prepares a browser export request and retains the private key needed to open its response.
 *
 * @returns The export request and a reader that validates the decrypted recovery-key file.
 */
export const createRecoveryKeyRecipient = async (): Promise<{
    request: z.infer<typeof recoveryKeyExportRequest>;
    open: (response: unknown) => Promise<RecoveryKeyFile>;
}> => {
    const recipient = await createRecipient(EXPORT_INFO);

    return {
        request: { version: 1 as const, publicKey: recipient.publicKey },
        open: async (response: unknown) =>
            recoveryKeyFile.parse(
                await recipient.open(recoveryKeyExportResponse.parse(response)),
            ),
    };
};

type CredentialRecipient = z.infer<typeof credentialRecipient>;

type CredentialEnvelope = z.infer<typeof credentialEnvelope>;

/**
 * Advertises a new recipient key for a credential submission scoped to one operation.
 *
 * @param purpose - The operation the recipient will accept.
 * @param recipientId - The identifier attached to the submitted credentials.
 *
 * @returns The public recipient and the reader bound to that operation and identifier.
 */
export const createCredentialRecipient = async (
    purpose: CredentialPurpose,
    recipientId: string,
): Promise<{
    recipient: CredentialRecipient;
    open: RecipientContext["open"];
}> => {
    const { publicKey, open } = await createRecipient(
        credentialInfo(purpose, recipientId),
    );
    return { recipient: { version: 1 as const, publicKey, recipientId }, open };
};

/**
 * Seals a credential submission to the recipient for its intended operation.
 *
 * @param purpose - The operation advertised by the credential endpoint.
 * @param recipient - The public recipient and its binding identifier.
 * @param input - The JSON payload to seal.
 *
 * @returns The sealed envelope to submit to the endpoint.
 */
export const sealCredentials = async (
    purpose: CredentialPurpose,
    { publicKey, recipientId }: CredentialRecipient,
    input: unknown,
): Promise<CredentialEnvelope> => {
    const seal = await createSender(
        publicKey,
        credentialInfo(purpose, recipientId),
    );
    return { ...(await seal(input)), recipientId };
};

export const recoveryStartRecipient = credentialRecipient;

export const recoveryStartEnvelope = credentialEnvelope;

/** Prepare a recipient for a local or Stash Pro restore. */
export const createRecoveryStartRecipient = (
    recipientId: string,
): ReturnType<typeof createCredentialRecipient> =>
    createCredentialRecipient("recovery-start", recipientId);

/** Seal a local or Stash Pro restore submission. */
export const sealRecoveryStart = (
    recipient: CredentialRecipient,
    input: unknown,
): Promise<CredentialEnvelope> =>
    sealCredentials("recovery-start", recipient, input);
