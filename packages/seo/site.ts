export const site = {
    name: "Stash",
} as const;

/**
 * Resolve page and fragment identifiers against this Stash installation's public origin.
 *
 * @param path - A site-relative reference, including optional search and hash components.
 * @returns The absolute HTTP or HTTPS URL for the reference.
 */
export const absoluteSiteUrl = (path: string = "/"): string => {
    const origin = new URL(
        process.env.STASH_PUBLIC_ORIGIN ||
            process.env.NEXTAUTH_URL ||
            "http://localhost:3000",
    ).origin;
    const url = new URL(path, origin);

    // Structured-data identifiers for local pages belong to this installation.
    if (!["https:", "http:"].includes(url.protocol) || url.origin !== origin)
        throw new Error("Expected an HTTP or HTTPS URL on the configured site");

    return url.href;
};
