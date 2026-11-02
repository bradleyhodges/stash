export interface MerchantDetails {
    brand: string;
    domain: string | null;
    entity: string | null;
    description: string | null;
    help: string | null;
    abn: string | null;
    phone: string | null;
}

/** Only public website domains may be sent to the icon providers. */
export function merchantDomain(value: unknown): string | null {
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
}

export function merchantWebsite(value: unknown): string | null {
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
}

const brands: Readonly<Record<string, string>> = {
    "amazon.com.au": "Amazon",
    "mcdonalds.com.au": "McDonald's",
    "woolworths.com.au": "Woolworths",
    "danmurphys.com.au": "Dan Murphy's",
    "bws.com.au": "BWS",
};

/** Shape verified business details without exposing provider metadata or location-specific brand names. */
export function merchantDetails(value: unknown): MerchantDetails | null {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const data = value as Record<string, unknown>;
    const text = (key: string, limit = 256) =>
        typeof data[key] === "string"
            ? data[key].trim().slice(0, limit) || null
            : null;
    const brand = text("brand");
    if (!brand) return null;
    const domain = merchantDomain(data.domain);

    return {
        brand: (domain && brands[domain]) || brand,
        domain,
        entity: text("entity"),
        description: text("description", 2000),
        help: merchantWebsite(data.help),
        abn: text("abn") ?? text("au_abn"),
        phone: text("phone"),
    };
}
