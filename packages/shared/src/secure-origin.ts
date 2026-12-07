const IPV4_LOOPBACK_PATTERN = /^127(?:\.\d{1,3}){3}$/;

/**
 * Accepts canonical HTTPS origins and the HTTP loopback origins browsers treat as local.
 *
 * @param origin - The complete serialized origin, with no path, query or credentials.
 *
 * @returns Whether the supplied origin is accepted for a secure browser operation.
 */
export const isSecureOrigin = (origin: string): boolean => {
    try {
        // Compare with the serialized origin before checking whether its protocol is allowed
        const url = new URL(origin);
        if (origin !== url.origin) return false;
        if (url.protocol === "https:") return true;
        if (url.protocol !== "http:") return false;

        // Permit the loopback forms that support secure-context APIs on plain HTTP
        const host = url.hostname.replace(/\.$/, "");
        return (
            host === "localhost" ||
            host.endsWith(".localhost") ||
            host === "[::1]" ||
            IPV4_LOOPBACK_PATTERN.test(host)
        );
    } catch {
        return false;
    }
};
