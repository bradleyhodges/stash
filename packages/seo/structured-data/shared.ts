import { absoluteSiteUrl, site as SITE } from "../site";

export const ORGANIZATION_ID = absoluteSiteUrl("/#organization");

export const WEBSITE_ID = absoluteSiteUrl("/#website");

export const ORGANIZATION = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: SITE.name,
    url: absoluteSiteUrl(),
    logo: absoluteSiteUrl("/opengraph-image.png"),
    image: absoluteSiteUrl("/opengraph-image.png"),
};

export const WEBSITE = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: SITE.name,
    url: absoluteSiteUrl(),
    inLanguage: "en-AU",
    publisher: {
        "@id": ORGANIZATION_ID,
    },
};

/**
 * Resolves a structured-data URL while allowing absolute external references.
 *
 * @param value - An absolute URL or a reference relative to the installation.
 *
 * @returns The resolved URL for use in structured data.
 *
 * @throws If a relative reference cannot be resolved on the installation's origin.
 */
export const absoluteStructuredDataUrl = (value: string): string => {
    try {
        return new URL(value).toString();
    } catch {
        return absoluteSiteUrl(value);
    }
};
