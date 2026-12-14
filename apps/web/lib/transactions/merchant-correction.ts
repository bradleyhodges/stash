import { publicIdSchema } from "@repo/shared/records/identifiers";
import { z } from "zod/v4";

export const MERCHANT_LOGO_MAX_BYTES = 4 * 1024 * 1024;
export const MERCHANT_LOGO_MAX_PIXELS = 40_000_000;
export const MERCHANT_LOGO_MAX_DIMENSION = 8_192;
export const MERCHANT_SEARCH_MAX_LENGTH = 100;
export const MERCHANT_HOSTED_SEARCH_MIN_LENGTH = 3;
export const MERCHANT_LOGO_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
] as const;
export const MERCHANT_CORRECTION_PATH = "/api/transactions/merchant-correction";

const WEB_URL = z
    .url({ protocol: /^https$/, hostname: z.regexes.domain })
    .max(512)
    .refine((value) => {
        const url = new URL(value);

        return !url.username && !url.password && !url.port;
    });
/** Match hosted text controls while allowing line breaks in a business description. */
const visibleMerchantText = (value: string): boolean =>
    Array.from(value).every((character) => {
        const code = character.charCodeAt(0);

        return (
            (code >= 32 && code !== 127) ||
            code === 9 ||
            code === 10 ||
            code === 13
        );
    });

const MERCHANT_NAME = z
    .string()
    .trim()
    .min(1)
    .max(160)
    .refine(visibleMerchantText);
const REMOTE_MERCHANT_ID = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const SEARCH_QUERY = z
    .string()
    .trim()
    .min(2)
    .max(MERCHANT_SEARCH_MAX_LENGTH)
    .refine(visibleMerchantText);
const transactionIdentity = {
    connectionId: publicIdSchema("connection"),
    accountId: publicIdSchema("account"),
    transactionId: publicIdSchema("txn"),
};

export const merchantCrop = z
    .strictObject({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
        width: z.number().min(0.001).max(1),
        height: z.number().min(0.001).max(1),
    })
    .refine(
        ({ x, y, width, height }) =>
            x + width <= 1.000001 && y + height <= 1.000001,
    );

export const merchantLocation = z.strictObject({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    label: z.string().trim().min(1).max(300).optional(),
});

export const merchantReport = z
    .strictObject({
        kind: z.enum(["business", "brand", "branch"]),
        name: MERCHANT_NAME,
        description: z
            .string()
            .trim()
            .min(1)
            .max(600)
            .refine(visibleMerchantText)
            .optional(),
        domain: z
            .string()
            .trim()
            .toLowerCase()
            .max(253)
            .regex(
                /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/,
            )
            .optional(),
        helpUrl: WEB_URL.optional(),
        locality: z
            .string()
            .trim()
            .min(1)
            .max(160)
            .refine(visibleMerchantText)
            .optional(),
        location: merchantLocation.optional(),
        brandId: REMOTE_MERCHANT_ID.optional(),
        brandName: MERCHANT_NAME.optional(),
    })
    .refine(
        ({ kind, brandId, brandName }) =>
            kind === "branch"
                ? Boolean(brandId) !== Boolean(brandName)
                : !brandId && !brandName,
        {
            path: ["brandName"],
            message: "Enter a parent brand for the location",
        },
    )
    .refine(
        ({ kind, locality, location }) =>
            kind !== "branch" || Boolean(locality || location),
        {
            path: ["locality"],
            message: "Enter the branch locality or set a map pin",
        },
    );

const drawnLogo = z.strictObject({
    type: z.enum(MERCHANT_LOGO_TYPES),
    base64: z.base64().max(4 * Math.ceil(MERCHANT_LOGO_MAX_BYTES / 3)),
    crop: merchantCrop.optional(),
});

const targetSelection = z.discriminatedUnion("source", [
    z.strictObject({
        source: z.literal("local"),
        id: publicIdSchema("merchant"),
    }),
    z.strictObject({ source: z.literal("community"), id: REMOTE_MERCHANT_ID }),
    z.strictObject({ source: z.literal("new"), report: merchantReport }),
]);

export const merchantCorrectionCommand = z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("search"), query: SEARCH_QUERY }),
    z.strictObject({
        action: z.literal("place"),
        query: SEARCH_QUERY.refine(
            (value) => value.length >= MERCHANT_HOSTED_SEARCH_MIN_LENGTH,
        ),
    }),
    z.strictObject({
        action: z.literal("preview"),
        ...transactionIdentity,
        merchantName: MERCHANT_NAME.optional(),
    }),
    z.strictObject({
        action: z.literal("apply"),
        ...transactionIdentity,
        requestId: z.uuid(),
        target: targetSelection,
        applyToSimilar: z.boolean(),
        reviewedTransactionVersions: z
            .record(publicIdSchema("txn"), z.string().regex(/^[a-f0-9]{64}$/))
            .optional(),
        reviewedTransactionIds: z
            .array(publicIdSchema("txn"))
            .max(20)
            .optional(),
        consent: z
            .strictObject({
                version: z.literal(1),
                preview: z.string().regex(/^[a-f0-9]{64}$/),
            })
            .optional(),
        logo: drawnLogo.optional(),
    }),
    z.strictObject({ action: z.literal("undo"), correctionId: z.uuid() }),
    z.strictObject({
        action: z.enum(["status", "cancel", "withdraw"]),
        requestId: z.uuid(),
    }),
]);

export type MerchantCrop = z.infer<typeof merchantCrop>;
export type MerchantLocation = z.infer<typeof merchantLocation>;
export type MerchantReportDraft = z.infer<typeof merchantReport>;
export type MerchantCorrectionCommand = z.infer<
    typeof merchantCorrectionCommand
>;
export type MerchantSelection = z.infer<typeof targetSelection>;
export type MerchantLogoUpload = z.infer<typeof drawnLogo>;

export type CorrectionSearchResult = {
    source: "local" | "community";
    id: string;
    name: string;
    kind: "business" | "brand" | "branch";
    brandId?: string;
    brandName?: string;
    locality?: string;
    domain?: string;
    pending?: boolean;
    remoteId?: string;
    localOnly?: boolean;
};

export type MerchantPlace = {
    id: string;
    label: string;
    lat: number;
    lng: number;
};

export type MerchantCorrectionPreview = {
    similarCount: number;
    sharingAvailable: boolean;
    activeCorrection: { id: string; requestId: string } | null;
    latestContributionRequestId: string | null;
    reviewableTransactions: {
        version: string;
        automatic: boolean;
        id: string;
        description: string;
        merchantName: string | null;
        currentMerchant: string | null;
        date: string | null;
    }[];
    example: {
        amountMinor: string;
        currency: string;
        description: string;
        merchantName: string | null;
        previousMerchantId: string | null;
        token: string;
    } | null;
};

export type MerchantCorrectionResult = {
    correctionId: string;
    similarCount: number;
    contributionQueued: boolean;
    requestId: string;
};

export type MerchantContributionDelivery = {
    state: "queued" | "sending" | "sent" | "cancelled" | "failed" | "withdrawn";
    operation: "submit" | "withdraw";
    attempts: number;
    errorCode: string | null;
    canWithdraw?: boolean;
};
