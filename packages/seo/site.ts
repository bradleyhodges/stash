export { SITE as site };

const SITE = {
    name: "Stash",
} as const;

const WEB_PROTOCOLS = ["http:", "https:"];

/**
 * Resolve page and fragment identifiers against this Stash installation's public origin.
 *
 * @param path - A site-relative reference, including optional search and hash components.
 *
 * @returns The absolute HTTP or HTTPS URL for the reference.
 *
 * @throws If the configured origin is invalid or the reference resolves outside it.
 */
export const absoluteSiteUrl = (path: string = "/"): string => {
    const configured = URL.parse(
        process.env.STASH_PUBLIC_ORIGIN ||
            process.env.NEXTAUTH_URL ||
            "http://localhost:3000",
    );
    if (!configured || !WEB_PROTOCOLS.includes(configured.protocol))
        throw new Error(
            "STASH_PUBLIC_ORIGIN or NEXTAUTH_URL must be an absolute HTTP or HTTPS URL",
        );

    // Resolve identifiers against the public origin of this installation
    const url = URL.parse(path, configured.origin);
    if (
        !url ||
        !WEB_PROTOCOLS.includes(url.protocol) ||
        url.origin !== configured.origin
    )
        throw new Error("Expected an HTTP or HTTPS URL on the configured site");

    return url.href;
};
