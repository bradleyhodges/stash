import dayjs from "dayjs";
import merge from "lodash.merge";
import type { Metadata } from "next";
import type { OpenGraph } from "next/dist/lib/metadata/types/opengraph-types";
import { absoluteSiteUrl, site as SITE } from "./site";

const DEFAULT_ROBOTS: NonNullable<Metadata["robots"]> = {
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

type MetadataGenerator = Omit<Metadata, "description" | "title"> & {
    title: string;
    description?: string;
    image?: string;
    lastModifiedAt?: string;
    createdAt?: string;
    canonicalPath?: string;
    addTitleSuffix?: boolean;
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
}: MetadataGenerator): ExtendedMetadata => {
    const parsedTitle = addTitleSuffix ? `${title} - ${SITE.name}` : title;
    const publishedTime = metadataTime(createdAt);
    const modifiedTime = metadataTime(lastModifiedAt);
    const timestamps = {
        ...(publishedTime && { publishedTime }),
        ...(modifiedTime && { modifiedTime }),
    };
    // Apply the standard page metadata before merging explicit caller overrides
    const defaultMetadata: ExtendedMetadata = {
        title: parsedTitle,
        description: description ?? "",
        applicationName: SITE.name,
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
            siteName: SITE.name,
            locale: "en_AU",
            ...(image && { images: [createImage(image, title)] }),
        },
        robots: createRobots(robots),
    };

    return merge(defaultMetadata, properties);
};

/** Keep authenticated pages out of search indexes. */
export const createPrivateMetadata = (
    properties: Parameters<typeof createMetadata>[0],
): ExtendedMetadata =>
    createMetadata({ ...properties, robots: "noindex, nofollow, noarchive" });

/** Omit timestamps the caller did not provide or that cannot be interpreted. */
const metadataTime = (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    const date = dayjs(value);
    return date.isValid() ? date.toISOString() : undefined;
};

/**
 * Resolves a metadata image to an HTTP or HTTPS URL without credentials.
 *
 * @param image - The absolute or site-relative URL supplied by the caller.
 * @param alt - The alt text for the Open Graph image.
 *
 * @returns A resolved image URL with the Open Graph dimensions.
 *
 * @throws If the URL cannot be used as a metadata image.
 */
const createImage = (
    image: string,
    alt: string,
): { url: string; width: number; height: number; alt: string } => {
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

/**
 * Expands a robots directive string to matching general and Googlebot settings.
 *
 * @param robots - The explicit robots settings or directive string, if supplied.
 *
 * @returns The robots metadata for the page.
 */
const createRobots = (
    robots: MetadataGenerator["robots"],
): Metadata["robots"] => {
    if (!robots) return DEFAULT_ROBOTS;

    if (typeof robots !== "string") return robots;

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
