import { z } from "zod/v4";

const addressId = z.string().regex(/^[a-z0-9][a-z0-9._:/-]{0,255}$/i);
const text = z.string().trim().min(1).max(300);
const amount = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const providerCalendar = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

/** REA source dates are Australian calendar dates, independent of the UTC check timestamp. */
export const propertySourceDateAt = (timestamp: string): string =>
    providerCalendar.format(new Date(timestamp));

/** Hosted Australian address suggestions, bounded to the provider's seven results. */
export const propertySearchResponseSchema = z.strictObject({
    apiVersion: z.literal("1"),
    suggestions: z
        .array(
            z.strictObject({
                id: addressId,
                address: text,
                addressLine1: text.max(240),
                addressCity: text.max(120),
                addressState: text.max(80),
                addressPostcode: text.max(20),
                countryCode: z.literal("AU"),
            }),
        )
        .max(7),
});

/** Whole AUD estimates; only complete, ordered provider observations cross this boundary. */
export const propertyValueResponseSchema = z
    .strictObject({
        apiVersion: z.literal("1"),
        addressId,
        currency: z.literal("AUD"),
        lastUpdated: z.iso.date(),
        lowRangeValue: amount,
        midRangeValue: amount,
        highRangeValue: amount,
        confidenceLevel: z.enum(["low", "medium", "high"]),
        checkedAt: z.iso.datetime(),
    })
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
