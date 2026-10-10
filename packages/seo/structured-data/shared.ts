import { absoluteSiteUrl, site } from "../site";

export const organizationId = absoluteSiteUrl("/#organization");
export const websiteId = absoluteSiteUrl("/#website");

export const organization = {
    "@context": "https://schema.org",
    "@type": ["Organization", "MedicalOrganization"],
    "@id": organizationId,
    name: site.name,
    legalName: site.legalName,
    url: site.url,
    logo: absoluteSiteUrl("/opengraph-image.png"),
    image: absoluteSiteUrl("/opengraph-image.png"),
    description: site.description,
    email: site.email,
    telephone: site.telephone,
    sameAs: site.sameAs,
    address: {
        "@type": "PostalAddress",
        ...site.address,
    },
    contactPoint: [
        {
            "@type": "ContactPoint",
            contactType: "customer support",
            telephone: site.telephone,
            email: site.email,
            areaServed: "AU-WA",
            availableLanguage: "en-AU",
        },
    ],
    areaServed: {
        "@type": "AdministrativeArea",
        name: "Western Australia",
    },
    knowsAbout: [
        "Event health services",
        "Event medical cover",
        "Pre-hospital healthcare",
        "Medic registration",
        "Weather health advisories",
    ],
};

export const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": websiteId,
    name: site.name,
    url: site.url,
    description: site.description,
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
