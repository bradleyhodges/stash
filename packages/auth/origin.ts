import type { NextAuthOptions } from "next-auth";
import { encode, type JWTEncodeParams } from "next-auth/jwt";

/**
 * Validate an explicitly configured authentication origin.
 *
 * @param value - The configured HTTP or HTTPS origin.
 *
 * @returns The normalized origin for cookies and redirects.
 *
 * @throws {Error} If the URL contains a path, credentials or other disallowed parts.
 */
export const configuredAuthOrigin = (value: string): string => {
    const url = new URL(value);
    if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== "/" ||
        url.search ||
        url.hash
    )
        throw new Error("Invalid configured authentication origin");

    return url.origin;
};

/**
 * Resolve an authentication origin from configuration or the direct request.
 *
 * @param configured - The preferred explicit origin, if configured.
 * @param requestUrl - The framework request URL.
 * @param directHost - The direct Host authority when available.
 *
 * @returns The normalized authentication origin.
 *
 * @throws {Error} If the selected origin or Host authority is invalid.
 */
export const resolveAuthOrigin = (
    configured: string,
    requestUrl: string,
    directHost?: string | null,
): string => {
    if (configured) return configuredAuthOrigin(configured);

    // Standalone Next request URLs may contain the process's binding address
    const request = new URL(requestUrl);
    if (directHost === undefined || directHost === null)
        return configuredAuthOrigin(request.origin);
    if (!directHost || /[\s/\\?#@]/u.test(directHost))
        throw new Error("Invalid request host");

    return configuredAuthOrigin(`${request.protocol}//${directHost}`);
};

/**
 * Require a configured authentication origin in production.
 *
 * @param configured - The deployment's configured origin.
 * @param requestUrl - The request URL used for development fallback.
 * @param directHost - The direct Host authority used for development fallback.
 * @param production - Whether request-derived origins are forbidden.
 *
 * @returns The selected origin or null when production configuration is missing.
 */
export const canonicalAuthenticationOrigin = (
    configured: string,
    requestUrl: string,
    directHost: string | null,
    production: boolean,
): string | null =>
    production && !configured
        ? null
        : resolveAuthOrigin(configured, requestUrl, directHost);

export const authSessionCookieName = (secure: boolean): string =>
    `${secure ? "__Secure-" : ""}next-auth.session-token`;

const matchesCookie = (name: string, base: string): boolean =>
    name === base ||
    new RegExp(`^${base.replaceAll(".", "\\.")}\\.\\d+$`).test(name);

interface AuthSessionPersistence {
    options: NextAuthOptions;
    apply: (response: Response) => Response;
}

/**
 * Apply the signed JWT's cookie persistence preference to a single response.
 *
 * @param options - The NextAuth options for the current request.
 *
 * @returns Request-scoped options and the response cookie updater.
 */
export const authSessionPersistence = (
    options: NextAuthOptions,
): AuthSessionPersistence => {
    let sessionOnly = false;

    // Observe the preference on the signed token while delegating encoding
    const scopedOptions: NextAuthOptions = {
        ...options,
        jwt: {
            ...options.jwt,
            encode: async (params: JWTEncodeParams): Promise<string> => {
                sessionOnly = params.token?.stashSessionOnly === true;

                return (options.jwt?.encode ?? encode)(params);
            },
        },
    };

    /**
     * Strip expiration from live session chunks while retaining explicit deletions.
     *
     * @param response - The response returned by NextAuth.
     *
     * @returns The response with its session cookies rewritten when applicable.
     */
    const apply = (response: Response): Response => {
        if (!sessionOnly) return response;

        // Keep cleanup cookies and non-session headers such as CSRF cookies intact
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

/**
 * Select a session cookie during an HTTP-to-HTTPS transition.
 *
 * @param secure - Whether the current request uses HTTPS.
 * @param names - The incoming cookie names, including any numbered chunks.
 *
 * @returns The secure cookie name when available or the legacy name during migration.
 */
export const authSessionCookieForRequest = (
    secure: boolean,
    names: readonly string[] = [],
): string => {
    const canonical = authSessionCookieName(secure);
    if (!secure || names.some((name) => matchesCookie(name, canonical)))
        return canonical;

    const legacy = authSessionCookieName(false);

    return names.some((name) => matchesCookie(name, legacy))
        ? legacy
        : canonical;
};

/**
 * Promote refreshed legacy cookies and retire their old names in one response.
 *
 * @param response - The response carrying NextAuth's cookie updates.
 * @param incomingNames - Legacy or secure cookie names received on the request.
 *
 * @returns The response with secure cookies and cleanup entries when a session changed.
 */
export const promoteSecureSessionCookies = (
    response: Response,
    incomingNames: readonly string[],
): Response => {
    const cookies = response.headers.getSetCookie();
    const legacy = authSessionCookieName(false);
    const secure = authSessionCookieName(true);
    const replaced = new Set(
        incomingNames.filter((name) => matchesCookie(name, legacy)),
    );

    // Collect every legacy name that needs cleanup, including numbered chunks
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

    // Publish the secure values and expire their legacy names together
    response.headers.delete("set-cookie");
    for (const cookie of normalized)
        response.headers.append("set-cookie", cookie);
    for (const name of replaced)
        response.headers.append(
            "set-cookie",
            `${name}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`,
        );

    return response;
};

/**
 * Restrict authentication redirects to the selected origin.
 *
 * @param url - The relative or absolute destination supplied by NextAuth.
 * @param origin - The canonical authentication origin.
 *
 * @returns The destination on that origin or the origin itself for invalid input.
 */
export const authRedirect = (url: string, origin: string): string => {
    try {
        const destination = new URL(url, origin);
        if (
            destination.origin === origin &&
            !destination.username &&
            !destination.password
        )
            return destination.toString();
    } catch {
        // Malformed destinations use the same fallback as cross-origin destinations
    }

    return origin;
};

/**
 * Rewrite middleware redirects to the canonical origin while preserving safe callback paths.
 *
 * @param location - The location returned by NextAuth middleware.
 * @param requestUrl - The request URL, which may use the proxy's internal origin.
 * @param origin - The canonical authentication origin.
 *
 * @returns The rewritten sign-in location.
 */
export const authMiddlewareRedirect = (
    location: string,
    requestUrl: string,
    origin: string,
): string => {
    const target = new URL(location, requestUrl);

    // Validate the callback against the internal and canonical origins before redirecting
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
};

/**
 * Scope NextAuth to the selected origin and matching session cookie.
 *
 * @param config - The base options shared by the authentication entry points.
 * @param origin - The selected origin for this request.
 * @param cookieNames - The available session cookie names and chunks.
 *
 * @returns An independent options object for a single request.
 *
 * @throws {Error} If the supplied origin is invalid.
 */
export const authOptionsForOrigin = (
    config: NextAuthOptions,
    origin: string,
    cookieNames: readonly string[] = [],
): NextAuthOptions => {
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
};

/**
 * Replace a proxy URL's origin while preserving the requested resource.
 *
 * @param destination - The parsed URL containing the path, query and fragment.
 * @param origin - The canonical origin to use.
 *
 * @returns The rebased URL.
 */
const rebaseOrigin = (destination: URL, origin: string): string => {
    const target = new URL(origin);
    target.pathname = destination.pathname;
    target.search = destination.search;
    target.hash = destination.hash;

    return target.toString();
};
