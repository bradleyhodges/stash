/** Accept HTTPS origins and the loopback names and IPs browsers treat as local. */
export const isSecureOrigin = (origin: string): boolean => {
    try {
        const url = new URL(origin);
        if (origin !== url.origin) return false;
        if (url.protocol === "https:") return true;
        if (url.protocol !== "http:") return false;

        const host = url.hostname.replace(/\.$/, "");
        return (
            host === "localhost" ||
            host.endsWith(".localhost") ||
            host === "[::1]" ||
            /^127(?:\.\d{1,3}){3}$/.test(host)
        );
    } catch {
        return false;
    }
};
