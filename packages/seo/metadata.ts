import dayjs from "dayjs";
import merge from "lodash.merge";
import type { Metadata } from "next";
import type { OpenGraph } from "next/dist/lib/metadata/types/opengraph-types";

import { absoluteSiteUrl, site } from "./site";

type MetadataGenerator = Omit<Metadata, "description" | "title"> & {
    title: string;
    description: string;
    image?: string;
    lastModifiedAt?: string;
    createdAt?: string;
    canonicalPath?: string;
    addTitleSuffix?: boolean;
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

/** Resolve a metadata image without admitting credentials or non-web URL schemes. */
const createImage = (image: string, alt: string) => {
    const url = URL.parse(image, absoluteSiteUrl());
    if (
        !url ||
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
    )
        throw new Error(
            "Metadata images require an HTTP or HTTPS URL without credentials",
        );

    return { url: url.href, width: 1200, height: 630, alt };
};

/** Omit timestamps the caller did not provide or that cannot be interpreted. */
const metadataTime = (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    const date = dayjs(value);
    return date.isValid() ? date.toISOString() : undefined;
};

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

/** Build page metadata and apply explicit caller overrides. */
export const createMetadata = ({
    title,
    description,
    image,
    lastModifiedAt,
    createdAt,
    canonicalPath,
    addTitleSuffix = true,
    robots,
    ...properties
}: Omit<MetadataGenerator, "description"> & {
    description?: string;
}): ExtendedMetadata => {
    const parsedTitle = addTitleSuffix ? `${title} - ${site.name}` : title;
    const publishedTime = metadataTime(createdAt);
    const modifiedTime = metadataTime(lastModifiedAt);
    const timestamps = {
        ...(publishedTime && { publishedTime }),
        ...(modifiedTime && { modifiedTime }),
    };
    const defaultMetadata: ExtendedMetadata = {
        title: parsedTitle,
        description: description ?? "",
        applicationName: site.name,
        referrer: "origin-when-cross-origin",
        formatDetection: {
            telephone: false,
        },
        ...(canonicalPath && {
            alternates: { canonical: absoluteSiteUrl(canonicalPath) },
        }),
        appleWebApp: {
            capable: true,
            statusBarStyle: "default",
            title: parsedTitle,
        },
        openGraph: {
            title: parsedTitle,
            description: description ?? "",
            ...(publishedTime || modifiedTime
                ? { type: "article", ...timestamps }
                : { type: "website" }),
            siteName: site.name,
            locale: "en_AU",
            ...(image && { images: [createImage(image, title)] }),
        },
        robots: createRobots(robots),
    };

    const metadata: Metadata = merge(defaultMetadata, properties);

    return metadata as ExtendedMetadata;
};

/** Keep authenticated pages out of search indexes. */
export const createPrivateMetadata = (
    properties: Parameters<typeof createMetadata>[0],
): ExtendedMetadata =>
    createMetadata({ ...properties, robots: "noindex, nofollow, noarchive" });
