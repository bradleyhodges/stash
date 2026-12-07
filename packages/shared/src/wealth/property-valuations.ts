import { z } from "zod/v4";

const PROVIDER_CALENDAR = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

const addressIdSchema = z.string().regex(/^[a-z0-9][a-z0-9._:/-]{0,255}$/i);

const addressTextSchema = z.string().trim().min(1).max(300);

const estimateAmountSchema = z
    .number()
    .int()
    .positive()
    .max(Number.MAX_SAFE_INTEGER);

/**
 * Resolves the source date for a REA observation in the provider's Australian calendar.
 *
 * @param timestamp - The UTC timestamp of the observation.
 *
 * @returns The provider's calendar date for that instant.
 */
export const propertySourceDateAt = (timestamp: string): string =>
    PROVIDER_CALENDAR.format(new Date(timestamp));

/** Hosted Australian address suggestions, bounded to the provider's seven results. */
export const propertySearchResponseSchema = z.strictObject({
    apiVersion: z.literal("1"),
    suggestions: z
        .array(
            z.strictObject({
                id: addressIdSchema,
                address: addressTextSchema,
                addressLine1: addressTextSchema.max(240),
                addressCity: addressTextSchema.max(120),
                addressState: addressTextSchema.max(80),
                addressPostcode: addressTextSchema.max(20),
                countryCode: z.literal("AU"),
            }),
        )
        .max(7),
});

/** Whole AUD estimates; only complete, ordered provider observations cross this boundary. */
export const propertyValueResponseSchema = z
    .strictObject({
        apiVersion: z.literal("1"),
        addressId: addressIdSchema,
        currency: z.literal("AUD"),
        lastUpdated: z.iso.date(),
        lowRangeValue: estimateAmountSchema,
        midRangeValue: estimateAmountSchema,
        highRangeValue: estimateAmountSchema,
        confidenceLevel: z.enum(["low", "medium", "high"]),
        checkedAt: z.iso.datetime(),
    })
    // Compare the provider's date against the check in the same local calendar
    .refine(
        (quote) =>
            Number.isFinite(Date.parse(quote.checkedAt)) &&
            quote.lastUpdated <= propertySourceDateAt(quote.checkedAt),
        "Source date cannot be after the Australian check date",
    )
    .refine(
        (quote) =>
            quote.lowRangeValue <= quote.midRangeValue &&
            quote.midRangeValue <= quote.highRangeValue,
        "Estimate ranges must be ordered",
    );

export type PropertySearchResponse = z.infer<
    typeof propertySearchResponseSchema
>;

export type PropertyValueResponse = z.infer<typeof propertyValueResponseSchema>;
