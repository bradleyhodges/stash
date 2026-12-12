import "server-only";

import { createHash, createPublicKey, verify } from "node:crypto";
import { ruleDocumentSchema } from "@repo/txn-merchant/schema";
import { z } from "zod";
import {
    merchantCoordinates,
    merchantKind,
    merchantRemoteId,
} from "./community-contracts";

export const MAX_CATALOGUE_ARTIFACT_BYTES = 4 * 1024 * 1024;
export const MAX_CATALOGUE_BYTES = 128 * 1024 * 1024;
export const MAX_CATALOGUE_RULES = 10_000;
const MAX_SIGNED_PAYLOAD_BYTES = 88 * 1024;

export const catalogueChannelSchema = z.enum(["pro", "public"]);
export type CatalogueChannel = z.infer<typeof catalogueChannelSchema>;

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
const signedManifest = z.strictObject({
    keyId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
    payload: z.base64url().max(MAX_SIGNED_PAYLOAD_BYTES),
    signature: z.base64url().length(86),
});

export const catalogueManifestSchema = z.strictObject({
    schemaVersion: z.literal(1),
    channel: catalogueChannelSchema,
    sequence: z.number().int().positive(),
    matchingVersion: z.string().min(1).max(128),
    metadataVersion: z.string().min(1).max(128),
    artifacts: z
        .array(
            z.strictObject({
                kind: z.enum(["catalogue", "logos"]),
                sha256: sha256Schema,
                bytes: z
                    .number()
                    .int()
                    .min(1)
                    .max(MAX_CATALOGUE_ARTIFACT_BYTES),
            }),
        )
        .min(1)
        .max(512),
});

export const catalogueMerchantSchema = z.strictObject({
    id: merchantRemoteId,
    name: z.string().min(1).max(256),
    kind: merchantKind,
    domain: z.string().max(253).optional(),
    description: z.string().max(2000).optional(),
    helpUrl: z.string().max(2048).url().optional(),
    locality: z.string().max(256).optional(),
    brandId: merchantRemoteId.optional(),
    brandName: z.string().max(256).optional(),
    location: merchantCoordinates.optional(),
    logoSha256: sha256Schema.optional(),
    aliases: z.array(z.string().min(1).max(256)).max(50).optional(),
});

export const catalogueRuleSchema = z.strictObject({
    id: z
        .string()
        .max(100)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    merchantId: merchantRemoteId,
    rule: ruleDocumentSchema,
});

export const catalogueArtifactSchema = z.strictObject({
    merchants: z.array(catalogueMerchantSchema).max(MAX_CATALOGUE_RULES * 2),
    rules: z.array(catalogueRuleSchema).max(MAX_CATALOGUE_RULES),
});

export const catalogueLogoArtifactSchema = z.strictObject({
    logos: z
        .array(
            z.strictObject({
                sha256: sha256Schema,
                base64: z.base64().max(174_764),
            }),
        )
        .max(MAX_CATALOGUE_RULES * 2),
});

export type CatalogueManifest = z.infer<typeof catalogueManifestSchema>;
export type CatalogueMerchant = z.infer<typeof catalogueMerchantSchema>;
export type CatalogueRule = z.infer<typeof catalogueRuleSchema>;

/** Verifies the signature before parsing the manifest and checks its aggregate limits. */
export const verifyCatalogueManifest = (
    document: unknown,
    channel: CatalogueChannel,
    keys: Readonly<Record<string, string>>,
): { manifest: CatalogueManifest; digest: string } => {
    const envelope = signedManifest.parse(document);
    if (!Object.hasOwn(keys, envelope.keyId))
        throw new Error("Unknown merchant catalogue signing key");

    // Trust only the configured Ed25519 key and the bytes covered by its signature
    const key = createPublicKey({
        key: Buffer.from(keys[envelope.keyId] ?? "", "base64url"),
        format: "der",
        type: "spki",
    });
    const payload = Buffer.from(envelope.payload, "base64url");
    if (
        key.asymmetricKeyType !== "ed25519" ||
        !verify(
            null,
            payload,
            key,
            Buffer.from(envelope.signature, "base64url"),
        )
    )
        throw new Error("Invalid merchant catalogue signature");

    // Bound the complete release and reject duplicate content references
    const manifest = catalogueManifestSchema.parse(
        JSON.parse(payload.toString("utf8")),
    );
    const total = manifest.artifacts.reduce(
        (size, artifact) => size + artifact.bytes,
        0,
    );
    const unique = new Set(
        manifest.artifacts.map((artifact) => artifact.sha256),
    );
    if (
        manifest.channel !== channel ||
        total > MAX_CATALOGUE_BYTES ||
        unique.size !== manifest.artifacts.length
    )
        throw new Error("Invalid merchant catalogue manifest");

    return {
        manifest,
        digest: createHash("sha256").update(payload).digest("hex"),
    };
};

/** Checks the JPEG frame and end marker before accepting a catalogue logo. */
export const isCatalogueJpeg = (bytes: Buffer): boolean => {
    if (
        bytes.length < 12 ||
        bytes.length > 131_072 ||
        bytes.readUInt16BE(0) !== 0xffd8 ||
        bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
    )
        return false;

    // Walk only headers preceding the first compressed scan
    for (let offset = 2; offset + 4 <= bytes.length; ) {
        if (bytes[offset] !== 0xff) return false;
        const marker = bytes[offset + 1];
        const length = bytes.readUInt16BE(offset + 2);
        if (marker === 0xda || length < 2 || offset + length + 2 > bytes.length)
            return false;
        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)
            return (
                length >= 8 &&
                bytes.readUInt16BE(offset + 5) === 128 &&
                bytes.readUInt16BE(offset + 7) === 128
            );

        offset += length + 2;
    }

    return false;
};
