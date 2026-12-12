import type { MerchantDetails } from "@repo/shared/merchants/types";

export type { MerchantDetails } from "@repo/shared/merchants/types";

const BRAND_DISPLAY_NAMES: Readonly<Record<string, string>> = {
    "amazon.com.au": "Amazon",
    "mcdonalds.com.au": "McDonald's",
    "woolworths.com.au": "Woolworths",
    "danmurphys.com.au": "Dan Murphy's",
    "bws.com.au": "BWS",
};

/**
 * Canonicalizes a public-looking merchant hostname for provider lookups.
 *
 * @param value - The candidate domain from a merchant identity.
 *
 * @returns The domain without a leading www label, or null for an invalid hostname.
 */
export const merchantDomain = (value: unknown): string | null => {
    if (typeof value !== "string") return null;

    const host = value
        .trim()
        .toLowerCase()
        .replace(/^www\./, "");

    return host.length <= 253 &&
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) &&
        !/\.(local|internal|localhost|test|invalid)$/.test(host)
        ? host
        : null;
};

/**
 * Validates a merchant website before exposing it as a support link.
 *
 * @param value - The candidate URL from a merchant identity.
 *
 * @returns The normalized HTTPS URL, or null for an invalid or credential-bearing URL.
 */
export const merchantWebsite = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value);

        return url.protocol === "https:" &&
            merchantDomain(url.hostname) &&
            !url.username &&
            !url.password
            ? url.href
            : null;
    } catch {
        return null;
    }
};

/**
 * Shapes the verified merchant identity for callers that display business details.
 *
 * @param value - The stored identity to narrow and sanitize.
 *
 * @returns Public display details, or null if the identity has no brand.
 */
export const merchantDetails = (value: unknown): MerchantDetails | null => {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;

    // Admit only bounded display strings from the stored provider object
    const data = value as Record<string, unknown>;
    const text = (key: string, limit = 256): string | null =>
        typeof data[key] === "string"
            ? data[key].trim().slice(0, limit) || null
            : null;
    const brand = text("brand");
    if (!brand) return null;

    // Prefer the known brand spelling for canonical domains
    const domain = merchantDomain(data.domain);
    const source =
        data.source === "local_correction"
            ? "local_correction"
            : typeof data.hosted_id === "string" &&
                data.source === "txn_merchant"
              ? "catalogue"
              : null;
    const brandName = text("brand_name");
    const position =
        data.coordinates && typeof data.coordinates === "object"
            ? (data.coordinates as Record<string, unknown>)
            : null;
    const latitude = position?.latitude;
    const longitude = position?.longitude;
    const coordinates =
        typeof latitude === "number" &&
        Number.isFinite(latitude) &&
        Math.abs(latitude) <= 90 &&
        typeof longitude === "number" &&
        Number.isFinite(longitude) &&
        Math.abs(longitude) <= 180
            ? {
                  latitude,
                  longitude,
                  label:
                      typeof position?.label === "string"
                          ? position.label.trim().slice(0, 256) || null
                          : null,
              }
            : null;

    return {
        brand: (!source && domain && BRAND_DISPLAY_NAMES[domain]) || brand,
        domain,
        entity: text("entity"),
        description: text("description", 2000),
        help: merchantWebsite(data.help),
        abn: text("abn") ?? text("au_abn"),
        phone: text("phone"),
        ...(brandName ? { brandName } : {}),
        ...(coordinates ? { coordinates } : {}),
        ...(source ? { source } : {}),
    };
};
