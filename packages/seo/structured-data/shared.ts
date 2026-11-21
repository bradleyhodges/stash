import { absoluteSiteUrl, site } from "../site";

export const organizationId = absoluteSiteUrl("/#organization");
export const websiteId = absoluteSiteUrl("/#website");

export const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": organizationId,
    name: site.name,
    url: absoluteSiteUrl(),
    logo: absoluteSiteUrl("/opengraph-image.png"),
    image: absoluteSiteUrl("/opengraph-image.png"),
};

export const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": websiteId,
    name: site.name,
    url: absoluteSiteUrl(),
    inLanguage: "en-AU",
    publisher: {
        "@id": organizationId,
    },
};

export const absoluteStructuredDataUrl = (value: string) => {
    try {
        return new URL(value).toString();
    } catch {
        return absoluteSiteUrl(value);
    }
};
