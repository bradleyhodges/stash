import { JsonLdScript } from "next-seo";
import type { ReactElement } from "react";
import { absoluteSiteUrl } from "../site";
import {
    absoluteStructuredDataUrl,
    ORGANIZATION_ID,
    WEBSITE_ID,
} from "./shared";

interface WebPageStructuredDataProperties {
    readonly path: string;
    readonly name: string;
    readonly description: string;
    readonly type?: string | string[];
    readonly image?: string;
    readonly about?: Record<string, unknown> | Record<string, unknown>[];
}

export const WebPageStructuredData = ({
    about,
    description,
    image,
    name,
    path,
    type = "WebPage",
}: WebPageStructuredDataProperties): ReactElement => {
    const pageUrl = absoluteSiteUrl(path);
    const data = {
        "@context": "https://schema.org",
        "@type": type,
        "@id": `${pageUrl}#webpage`,
        url: pageUrl,
        name,
        description,
        inLanguage: "en-AU",
        isPartOf: {
            "@id": WEBSITE_ID,
        },
        publisher: {
            "@id": ORGANIZATION_ID,
        },
        ...(image ? { image: absoluteStructuredDataUrl(image) } : {}),
        ...(about ? { about } : {}),
    };

    return (
        <JsonLdScript
            data={data}
            id={`${path.replaceAll("/", "-") || "home"}-webpage`}
            scriptKey={`${path}-webpage`}
        />
    );
};
