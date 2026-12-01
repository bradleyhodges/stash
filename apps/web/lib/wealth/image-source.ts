/** Accept same-origin paths and credential-free HTTPS image sources. */
export const getSafeImageSource = (
    src: string | null | undefined,
): string | null => {
    const source = src?.trim();
    if (!source || /[\t\n\r\\]/.test(source)) return null;

    if (source.startsWith("/")) return source.startsWith("//") ? null : source;

    try {
        const url = new URL(source);

        return url.protocol === "https:" && !url.username && !url.password
            ? url.href
            : null;
    } catch {
        return null;
    }
};
