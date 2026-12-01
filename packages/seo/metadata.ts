import dayjs from "dayjs";
import merge from "lodash.merge";
import type { Metadata } from "next";
import type { OpenGraph } from "next/dist/lib/metadata/types/opengraph-types";

import { site } from "./site";

type MetadataGenerator = Omit<Metadata, "description" | "title"> & {
    title: string;
    description: string;
    image?: string;
    lastModifiedAt?: string;
    createdAt?: string;
    canonicalPath?: string;
    addTitleSuffix?: boolean;
    fromShopProduct?: null | string;
};

const defaultRobots: NonNullable<Metadata["robots"]> = {
    index: true,
    follow: true,
    googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
    },
};

export type ExtendedMetadata = Metadata & {
    openGraph: OpenGraph & {
        type?: "website" | "article" | "product";
        article?: {
            publishedTime?: string;
            modifiedTime?: string;
        };
    };
};

const createImage = (image: string | undefined, alt: string) => ({
    url: image,
    width: 1200,
    height: 630,
    alt,
});

const createRobots = (
    robots: MetadataGenerator["robots"],
): Metadata["robots"] => {
    if (!robots) {
        return defaultRobots;
    }

    if (typeof robots !== "string") {
        return robots;
    }

    const normalizedRobots = robots.toLowerCase();
    const index = !normalizedRobots.includes("noindex");
    const follow = !normalizedRobots.includes("nofollow");

    return {
        index,
        follow,
        nocache:
            normalizedRobots.includes("noarchive") ||
            normalizedRobots.includes("nocache"),
        googleBot: {
            index,
            follow,
            "max-image-preview": "large",
            "max-snippet": index ? -1 : 0,
            "max-video-preview": -1,
        },
    };
};

export const createMetadata = ({
    title,
    description,
    image,
    lastModifiedAt,
    createdAt,
    canonicalPath,
    addTitleSuffix = true,
    fromShopProduct = null,
    robots,
    ...properties
}: Omit<MetadataGenerator, "description"> & {
    description?: string;
}): ExtendedMetadata => {
    const parsedTitle = addTitleSuffix ? `${title} - ${site.name}` : title;
    const _metadataImage = createImage(image, title);
    const defaultMetadata: ExtendedMetadata = {
        title: parsedTitle,
        description: description ?? "",
        applicationName: site.name,
        referrer: "origin-when-cross-origin",
        formatDetection: {
            telephone: false,
        },
        appleWebApp: {
            capable: true,
            statusBarStyle: "default",
            title: parsedTitle,
        },
        openGraph: {
            title: parsedTitle,
            description: description ?? "",
            type: "website",
            siteName: site.name,
            locale: "en_AU",
        },
        robots: createRobots(robots),
    };

    if (lastModifiedAt && defaultMetadata.openGraph) {
        defaultMetadata.openGraph.type = "article";
        defaultMetadata.openGraph.article = {
            publishedTime: dayjs(createdAt).toISOString(),
            modifiedTime: dayjs(lastModifiedAt).toISOString(),
        };
    }

    const metadata: Metadata = merge(defaultMetadata, properties);

    return metadata as ExtendedMetadata;
};

/** Keep authenticated pages out of search indexes. */
export const createPrivateMetadata = (
    properties: Parameters<typeof createMetadata>[0],
): ExtendedMetadata =>
    createMetadata({ ...properties, robots: "noindex, nofollow, noarchive" });
