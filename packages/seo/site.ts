const fallbackSiteUrl = "";

const _normalizeSiteUrl = (value?: string) => {
    if (!value) {
        return fallbackSiteUrl;
    }

    const url = value.startsWith("http") ? value : `https://${value}`;

    try {
        const parsedUrl = new URL(url);

        if (
            parsedUrl.hostname === "localhost" ||
            parsedUrl.hostname === "127.0.0.1" ||
            parsedUrl.hostname.endsWith(".localhost")
        ) {
            return fallbackSiteUrl;
        }

        return parsedUrl.origin;
    } catch {
        return fallbackSiteUrl;
    }
};

export const site = {
    name: "Stash",
} as const;

// export const absoluteSiteUrl = (path = "/") => {
//     const normalizedPath = path.startsWith("/") ? path : `/${path}`;

//     return new URL(normalizedPath, site.url).toString();
// };
