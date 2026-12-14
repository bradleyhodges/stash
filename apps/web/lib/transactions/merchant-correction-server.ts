import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type {
    MerchantCorrectionIdentity,
    MerchantCorrectionSample,
} from "@repo/database/merchants/corrections";
import { fromPublicId } from "@repo/shared/records/identifiers";
import sharp from "sharp";
import { WealthAccessError } from "@/lib/wealth/security";

import type {
    MerchantCorrectionPreview,
    MerchantLogoUpload,
} from "./merchant-correction";
import {
    MERCHANT_LOGO_MAX_BYTES,
    MERCHANT_LOGO_MAX_DIMENSION,
    MERCHANT_LOGO_MAX_PIXELS,
} from "./merchant-correction";

const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf("currency"));
const LOGO_FORMATS = {
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
};
const MIN_INT64 = -(2n ** 63n);
const MAX_INT64 = 2n ** 63n - 1n;

type PublicTransactionIdentity = {
    connectionId: string;
    accountId: string;
    transactionId: string;
};

/** Use the same internal storage identifiers as the existing transaction review. */
export const correctionIdentity = (
    identity: PublicTransactionIdentity,
): PublicTransactionIdentity => ({
    connectionId: fromPublicId("connection", identity.connectionId),
    accountId: fromPublicId("account", identity.accountId),
    transactionId: fromPublicId("txn", identity.transactionId),
});

/** Build the exact minimized, owner-bound example shown before consent. */
export const correctionExample = (
    sample: MerchantCorrectionSample,
    owner: string,
    identity: PublicTransactionIdentity,
): MerchantCorrectionPreview["example"] => {
    const currency = sample.currency?.toUpperCase() ?? "";
    if (
        !sample.amountMinor ||
        !/^-?(?:0|[1-9]\d{0,18})$/.test(sample.amountMinor) ||
        !SUPPORTED_CURRENCIES.has(currency)
    )
        return null;

    const amount = BigInt(sample.amountMinor);
    if (amount < MIN_INT64 || amount > MAX_INT64) return null;
    const key = process.env.AUTH_SECRET;
    if (!key || key.length < 32) return null;

    // Use the unformatted bank fields so a previous merchant match cannot become an example
    const description = redactMerchantText(sample.description, 400);
    if (!description) return null;
    const example = {
        amountMinor: amount.toString(),
        currency,
        description,
        merchantName:
            redactMerchantText(sample.merchantName ?? "", 160) || null,
        previousMerchantId: sample.previousMerchantId,
    };

    // Bind consent to the owner, bank transaction and exact visible values
    const token = createHmac("sha256", key)
        .update(
            JSON.stringify([
                "merchant-example-v1",
                owner,
                identity.connectionId,
                identity.accountId,
                identity.transactionId,
                example,
            ]),
        )
        .digest("hex");

    return { ...example, token };
};

/** Reject consent for an example whose source changed after review. */
export const checkCorrectionConsent = (
    example: MerchantCorrectionPreview["example"],
    token: string,
): Omit<NonNullable<MerchantCorrectionPreview["example"]>, "token"> => {
    if (
        !example ||
        !timingSafeEqual(
            Buffer.from(token, "hex"),
            Buffer.from(example.token, "hex"),
        )
    )
        throw new WealthAccessError(
            "The transaction example changed. Review it again before sharing.",
            409,
        );

    return {
        amountMinor: example.amountMinor,
        currency: example.currency,
        description: example.description,
        merchantName: example.merchantName,
        previousMerchantId: example.previousMerchantId,
    };
};

/** Encode the cropped logo once and leave the source file and its metadata on the instance. */
export const normalizeMerchantLogo = async (
    logo: MerchantLogoUpload,
): Promise<{ bytes: Uint8Array; mediaType: "image/jpeg"; sha512: string }> => {
    const bytes = Buffer.from(logo.base64, "base64");
    if (!bytes.length || bytes.length > MERCHANT_LOGO_MAX_BYTES)
        throw new WealthAccessError("Choose a logo up to 4 MB.", 413);

    try {
        let image = sharp(bytes, {
            limitInputPixels: MERCHANT_LOGO_MAX_PIXELS,
            failOn: "warning",
        });
        const metadata = await image.metadata();
        if (
            metadata.format !== LOGO_FORMATS[logo.type] ||
            !metadata.width ||
            !metadata.height ||
            metadata.width > MERCHANT_LOGO_MAX_DIMENSION ||
            metadata.height > MERCHANT_LOGO_MAX_DIMENSION ||
            metadata.width * metadata.height > MERCHANT_LOGO_MAX_PIXELS ||
            (metadata.pages ?? 1) !== 1
        )
            throw new Error("Invalid logo dimensions or type");

        // Apply camera orientation before interpreting the browser's crop coordinates
        image = image.autoOrient();
        if (logo.crop) {
            const { width, height } = metadata.autoOrient;
            const expectedWidth = logo.crop.width * width;
            const expectedHeight = logo.crop.height * height;
            if (
                expectedWidth < 1 ||
                expectedHeight < 1 ||
                Math.abs(expectedWidth - expectedHeight) > 2
            )
                throw new Error("Invalid square crop");

            const side = Math.round(Math.min(expectedWidth, expectedHeight));
            image = image.extract({
                left: Math.min(width - side, Math.round(logo.crop.x * width)),
                top: Math.min(height - side, Math.round(logo.crop.y * height)),
                width: side,
                height: side,
            });
        }

        // Use the same JPEG settings as scripts/optimize-images and strip all source metadata
        const jpeg = await image
            .resize(128, 128, { fit: "contain", background: "#ffffff" })
            .flatten({ background: "#ffffff" })
            .toColourspace("srgb")
            .jpeg({
                quality: 84,
                mozjpeg: true,
                progressive: true,
                chromaSubsampling: "4:2:0",
            })
            .timeout({ seconds: 10 })
            .toBuffer();

        return {
            bytes: jpeg,
            mediaType: "image/jpeg",
            sha512: createHash("sha512").update(jpeg).digest("hex"),
        };
    } catch {
        throw new WealthAccessError(
            "Choose a still JPEG, PNG or WebP logo up to 40 megapixels with a valid crop.",
        );
    }
};

/** Map a verified report or advertised merchant into the local identity representation. */
export const correctionMerchant = (target: {
    locality?: string;
    kind?: MerchantCorrectionIdentity["kind"];
    name: string;
    domain?: string;
    description?: string;
    helpUrl?: string;
    brandName?: string;
    location?: { lat: number; lng: number; label?: string };
    id?: string;
}): MerchantCorrectionIdentity => ({
    name: target.name,
    locality: target.locality,
    kind: target.kind,
    domain: target.domain,
    description: target.description,
    helpUrl: target.helpUrl,
    brandName: target.brandName,
    remoteId: target.id,
    location: target.location
        ? {
              latitude: target.location.lat,
              longitude: target.location.lng,
              label: target.location.label,
          }
        : null,
});

/** Remove common payment references and direct contact identifiers before review. */
const redactMerchantText = (value: string, maximum: number): string =>
    value
        .normalize("NFKC")
        .replace(/\p{C}+/gu, " ")
        .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[email]")
        .replace(/https?:\/\/[^\s]+/giu, "[link]")
        .replace(
            /\b(?:ref(?:erence)?|order|invoice|receipt|account|acct|card)\s*(?:number\b|no\.?\s|[:#])\s*[\p{L}\p{Number}_-]{4,}/giu,
            "[reference]",
        )
        .replace(/(?:\+?\d[ .()/-]*){7,}\d/gu, "[number]")
        .replace(
            /\b(?=[A-Z0-9_-]{10,}\b)(?=[A-Z0-9_-]*\d)[A-Z0-9_-]+\b/giu,
            "[reference]",
        )
        .replace(/\s+/gu, " ")
        .trim()
        .slice(0, maximum);
