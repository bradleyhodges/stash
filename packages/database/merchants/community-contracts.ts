import { z } from "zod";

export const MERCHANT_LOGO_INPUT_LIMIT = 4 * 1024 * 1024;

export const merchantRemoteId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const merchantKind = z.enum(["business", "brand", "branch"]);
export const merchantCoordinates = z.strictObject({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
});

const httpsUrl = z
    .string()
    .max(2048)
    .pipe(z.url({ protocol: /^https$/, hostname: z.regexes.domain }))
    .refine((value) => {
        const url = new URL(value);

        return !url.username && !url.password && !url.port;
    });

export const merchantReportTarget = z
    .strictObject({
        kind: merchantKind,
        name: z.string().trim().min(1).max(160),
        domain: z
            .string()
            .trim()
            .toLowerCase()
            .max(253)
            .regex(
                /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/,
            )
            .optional(),
        helpUrl: httpsUrl.optional(),
        description: z.string().trim().min(1).max(2000).optional(),
        locality: z.string().trim().min(1).max(160).optional(),
        location: merchantCoordinates.optional(),
        brandId: merchantRemoteId.optional(),
        brandName: z.string().trim().min(1).max(160).optional(),
    })
    .refine((target) =>
        target.kind === "branch"
            ? Boolean(target.brandId) !== Boolean(target.brandName) &&
              Boolean(target.locality || target.location)
            : !target.brandId && !target.brandName,
    );

export const merchantLogoCrop = z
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

export const merchantContributionReport = z.strictObject({
    idempotencyKey: z.uuid(),
    consentVersion: z.literal(1),
    example: z.strictObject({
        amountMinor: z.string().refine((value) => {
            if (!/^-?(0|[1-9]\d{0,18})$/.test(value)) return false;
            const amount = BigInt(value);

            return amount >= -(2n ** 63n) && amount < 2n ** 63n;
        }),
        currency: z.string().regex(/^[A-Z]{3}$/),
        description: z.string().trim().min(1).max(512),
        merchantName: z.string().trim().min(1).max(256).nullable(),
    }),
    target: z.union([
        z.strictObject({ id: merchantRemoteId }),
        merchantReportTarget,
    ]),
    previousMerchantId: merchantRemoteId.optional(),
    crop: merchantLogoCrop.optional(),
});

export const merchantSearchResult = z.strictObject({
    id: merchantRemoteId,
    name: z.string().min(1).max(256),
    kind: merchantKind,
    brandId: merchantRemoteId.optional(),
    brandName: z.string().max(256).optional(),
    locality: z.string().max(256).optional(),
    domain: z.string().max(253).optional(),
    pending: z.boolean(),
});

export const merchantPlaceResult = merchantCoordinates.extend({
    id: z.string().min(1).max(128),
    label: z.string().min(1).max(512),
});

export const merchantReceipt = z.string().min(24).max(256);
export const merchantContributionResponse = z.strictObject({
    merchantId: merchantRemoteId,
    receipt: merchantReceipt,
    logoBase64: z.base64().max(174_764).optional(),
});

export type MerchantContributionReport = z.input<
    typeof merchantContributionReport
>;
export type MerchantSearchResult = z.infer<typeof merchantSearchResult>;
export type MerchantPlaceResult = z.infer<typeof merchantPlaceResult>;
