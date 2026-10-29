import { JsonLdScript } from "next-seo";
import type { ReactElement } from "react";

import { absoluteSiteUrl } from "../site";
import { organizationId } from "./shared";

interface ServiceStructuredDataProperties {
    readonly path: string;
    readonly name: string;
    readonly description: string;
    readonly serviceType: string;
    readonly audience?: string;
}

export const ServiceStructuredData = ({
    audience,
    description,
    name,
    path,
    serviceType,
}: ServiceStructuredDataProperties): ReactElement => {
    const serviceUrl = absoluteSiteUrl(path);
    const data = {
        "@context": "https://schema.org",
        "@type": "Service",
        "@id": `${serviceUrl}#service`,
        url: serviceUrl,
        name,
        description,
        serviceType,
        provider: {
            "@id": organizationId,
        },
        areaServed: {
            "@type": "AdministrativeArea",
            name: "Western Australia",
        },
        ...(audience
            ? {
                  audience: {
                      "@type": "Audience",
                      audienceType: audience,
                  },
              }
            : {}),
    };

    return (
        <JsonLdScript
            data={data}
            id={`${path.replaceAll("/", "-") || "home"}-service`}
            scriptKey={`${path}-service`}
        />
    );
};
