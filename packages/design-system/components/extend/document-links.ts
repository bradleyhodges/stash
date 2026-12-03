const controlOrBackslash = /[\p{Cc}\\]/u;
const uriScheme = /^[a-z][a-z0-9+.-]*:/iu;
const webAuthority = /^https?:\/\/[^/?#@]+(?:[/?#]|$)/iu;

/**
 * Normalize a document link to an absolute HTTP or HTTPS destination.
 *
 * @param value - An authored or imported link.
 * @param allowBareHost - Permit the editor to add HTTPS to a bare host.
 * @returns The URL, or null when the destination is invalid or unsupported.
 */
export const normalizeDocumentWebLink = (
    value: unknown,
    allowBareHost = false,
): string | null => {
    if (typeof value !== "string" || controlOrBackslash.test(value))
        return null;

    const input = value.trim();
    if (!input || /\s/u.test(input)) return null;

    // Imported destinations must declare their scheme; only authoring may add one.
    const candidate =
        allowBareHost && !uriScheme.test(input) ? `https://${input}` : input;
    if (!webAuthority.test(candidate)) return null;

    try {
        const url = new URL(candidate);
        return url.href;
    } catch {
        return null;
    }
};

/** Preserve DOCX bookmarks and normalize web addresses added in the editor. */
export const normalizeDocxLink = (value: string): string | null => {
    const input = value.trim();
    if (
        input.startsWith("#") &&
        input.length > 1 &&
        !controlOrBackslash.test(value)
    )
        return input;

    return normalizeDocumentWebLink(value, true);
};

/** Open a validated document URL without disclosing the opener or referrer. */
export const openDocumentWebLink = (value: unknown): boolean => {
    const destination = normalizeDocumentWebLink(value);
    if (!destination) return false;

    window.open(destination, "_blank", "noopener,noreferrer");

    return true;
};
