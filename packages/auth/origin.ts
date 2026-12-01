import type { NextAuthOptions } from "next-auth";
import { encode } from "next-auth/jwt";

/** Validate explicitly configured origins before trusting them across a proxy. */
export function configuredAuthOrigin(value: string): string {
    const url = new URL(value);
    if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
    ) {
        throw new Error("Invalid configured authentication origin");
    }

    return url.origin;
}

/** Use the direct Host authority because standalone Next URLs may contain its bind address. */
export function resolveAuthOrigin(
    configured: string,
    requestUrl: string,
    directHost?: string | null,
): string {
    if (configured) return configuredAuthOrigin(configured);
    const request = new URL(requestUrl);
    if (directHost === undefined || directHost === null)
        return configuredAuthOrigin(request.origin);
    if (!directHost || /[\s/\\?#@]/u.test(directHost))
        throw new Error("Invalid request host");

    return configuredAuthOrigin(`${request.protocol}//${directHost}`);
}

/** Production authentication has no request-derived origin fallback. */
export const canonicalAuthenticationOrigin = (
    configured: string,
    requestUrl: string,
    directHost: string | null,
    production: boolean,
): string | null =>
    production && !configured
        ? null
        : resolveAuthOrigin(configured, requestUrl, directHost);

export function authSessionCookieName(secure: boolean): string {
    return `${secure ? "__Secure-" : ""}next-auth.session-token`;
}

const matchesCookie = (name: string, base: string) =>
    name === base ||
    new RegExp(`^${base.replaceAll(".", "\\.")}\\.\\d+$`).test(name);

/** Write browser-session cookies when the signed JWT carries that preference. */
export const authSessionPersistence = (options: NextAuthOptions) => {
    let sessionOnly = false;
    const scopedOptions: NextAuthOptions = {
        ...options,
        jwt: {
            ...options.jwt,
            encode: async (params) => {
                sessionOnly = params.token?.stashSessionOnly === true;
                return (options.jwt?.encode ?? encode)(params);
            },
        },
    };

    /** Strip expiration from live session chunks while retaining explicit deletions. */
    const apply = (response: Response): Response => {
        if (!sessionOnly) return response;

        const updated = response.headers.getSetCookie().map((cookie) => {
            const separator = cookie.indexOf("=");
            const name = cookie.slice(0, separator);
            if (
                cookie[separator + 1] === ";" ||
                ![false, true].some((secure) =>
                    matchesCookie(name, authSessionCookieName(secure)),
                )
            )
                return cookie;

            return cookie.replace(/;\s*(?:Expires|Max-Age)=[^;]*/giu, "");
        });
        response.headers.delete("set-cookie");
        for (const cookie of updated)
            response.headers.append("set-cookie", cookie);

        return response;
    };

    return { options: scopedOptions, apply };
};

/** Read old signed cookies during an HTTP-to-HTTPS transition, preferring the secure cookie. */
export function authSessionCookieForRequest(
    secure: boolean,
    names: readonly string[] = [],
): string {
    const canonical = authSessionCookieName(secure);
    if (!secure || names.some((name) => matchesCookie(name, canonical)))
        return canonical;
    const legacy = authSessionCookieName(false);

    return names.some((name) => matchesCookie(name, legacy))
        ? legacy
        : canonical;
}

/** Promote refreshed legacy session cookies and retire their old names atomically in one response. */
export function promoteSecureSessionCookies(
    response: Response,
    incomingNames: readonly string[],
): Response {
    const cookies = response.headers.getSetCookie();
    const legacy = authSessionCookieName(false);
    const secure = authSessionCookieName(true);
    const replaced = new Set(
        incomingNames.filter((name) => matchesCookie(name, legacy)),
    );
    let sessionChanged = false;
    const normalized = cookies.map((cookie) => {
        const name = cookie.slice(0, cookie.indexOf("="));
        if (matchesCookie(name, secure)) sessionChanged = true;
        if (!matchesCookie(name, legacy)) return cookie;
        sessionChanged = true;
        replaced.add(name);

        return `__Secure-${cookie}`;
    });
    if (!sessionChanged) return response;
    response.headers.delete("set-cookie");
    for (const cookie of normalized)
        response.headers.append("set-cookie", cookie);
    for (const name of replaced)
        response.headers.append(
            "set-cookie",
            `${name}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`,
        );

    return response;
}

/** Callback URLs are restricted to the selected origin, including in local development. */
export function authRedirect(url: string, origin: string): string {
    try {
        const destination = new URL(url, origin);
        if (
            destination.origin === origin &&
            !destination.username &&
            !destination.password
        )
            return destination.toString();
    } catch {
        // Invalid destinations return to the configured application origin.
    }

    return origin;
}

/** Preserve the requested path when a proxy's internal origin differs from the public one. */
function rebaseOrigin(destination: URL, origin: string): string {
    const target = new URL(origin);
    target.pathname = destination.pathname;
    target.search = destination.search;
    target.hash = destination.hash;

    return target.toString();
}

export function authMiddlewareRedirect(
    location: string,
    requestUrl: string,
    origin: string,
): string {
    const target = new URL(location, requestUrl);
    // Middleware validates the callback against the request and public origins before returning a redirect.
    // react-doctor-disable-next-line url-prefilled-privileged-action
    const callback = target.searchParams.get("callbackUrl");
    if (callback) {
        try {
            const destination = new URL(callback, requestUrl);
            if (destination.origin === new URL(requestUrl).origin) {
                target.searchParams.set(
                    "callbackUrl",
                    rebaseOrigin(destination, origin),
                );
            } else if (
                destination.origin !== origin ||
                destination.username ||
                destination.password
            ) {
                target.searchParams.set("callbackUrl", origin);
            }
        } catch {
            target.searchParams.set("callbackUrl", origin);
        }
    }

    return rebaseOrigin(target, origin);
}

/** Copy options per request so concurrent requests cannot change each other's origin. */
export function authOptionsForOrigin(
    config: NextAuthOptions,
    origin: string,
    cookieNames: readonly string[] = [],
): NextAuthOptions {
    const canonicalOrigin = configuredAuthOrigin(origin);
    const secure = canonicalOrigin.startsWith("https://");

    return {
        ...config,
        origin: canonicalOrigin,
        useSecureCookies: secure,
        callbacks: {
            ...config.callbacks,
            redirect: ({ url }) => authRedirect(url, canonicalOrigin),
        },
        cookies: {
            ...config.cookies,
            sessionToken: {
                name: authSessionCookieForRequest(secure, cookieNames),
                options: { httpOnly: true, sameSite: "lax", path: "/", secure },
            },
        },
    };
}
