export const SUPABASE_AUTH_CACHE_HEADERS = {
    "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
    Expires: "0",
    Pragma: "no-cache",
} as const;

type HeaderSource = Headers | Record<string, string> | null | undefined;

const applyHeaderSource = (target: Headers, source: HeaderSource) => {
    if (!source) {
        return;
    }

    if (source instanceof Headers) {
        source.forEach((value, key) => {
            target.set(key, value);
        });
        return;
    }

    for (const [key, value] of Object.entries(source)) {
        target.set(key, value);
    }
};

export const applySupabaseAuthResponseHeaders = (
    target: Headers,
    source?: HeaderSource,
) => {
    applyHeaderSource(target, SUPABASE_AUTH_CACHE_HEADERS);
    applyHeaderSource(target, source);
};
