import { middleware as authMiddleware } from "@repo/auth";
import { noseconeMiddleware, noseconeOptions } from "@repo/security/middleware";
import type { NextFetchEvent, NextProxy, NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { resolveDeferredLaunchProxyRewrite } from "@/app/utils/deferred-launch-proxy";
import {
    CSRF_COOKIE_NAME,
    CSRF_COOKIE_OPTIONS,
    portalCsrfRequestHeaders,
    resolvePortalCsrfToken,
} from "@/lib/auth/csrf-token";
import { applyPortalContentSecurityPolicy } from "@/lib/contentSecurityPolicy";

// Initialise the security headers middleware
const securityHeaders = noseconeMiddleware(noseconeOptions);

const PUBLIC_CACHE_PATH_PREFIXES = [
    "/auth",
    "/api/auth/callback",
    "/health",
    "/error-pages",
    "/not-found",
    "/setup",
];

const shouldApplyPrivateNoStore = (pathname: string) =>
    pathname.startsWith("/api") ||
    !PUBLIC_CACHE_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));

type ProxyResult = Awaited<ReturnType<NextProxy>>;

const applyPrivateNoStoreHeaders = (response: Response) => {
    response.headers.set(
        "Cache-Control",
        "private, no-cache, no-store, must-revalidate, max-age=0",
    );
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
};

const applyMissingHeaders = (response: Response, fallback: Response) => {
    fallback.headers.forEach((value, key) => {
        if (
            response.headers.has(key) ||
            key.toLowerCase().startsWith("x-middleware-")
        ) {
            return;
        }

        response.headers.set(key, value);
    });
};

const applyPortalCsrfCookie = (
    response: Response,
    request: NextRequest,
    token: string,
) => {
    if (!(response instanceof NextResponse)) {
        return;
    }

    response.cookies.set(CSRF_COOKIE_NAME, token, {
        ...CSRF_COOKIE_OPTIONS,
        secure: request.nextUrl.protocol === "https:",
    });
};

const resolveResponse = (
    authResult: ProxyResult,
    securityResponse: Response,
    request: NextRequest,
) => {
    if (authResult instanceof Response) {
        const pathname = request.nextUrl.pathname;
        const location = authResult.headers.get("location");
        if (
            pathname.startsWith("/api/") &&
            !pathname.startsWith("/api/auth/") &&
            authResult.status >= 300 &&
            authResult.status < 400 &&
            location
        ) {
            const redirect = new URL(location, request.url);
            if (redirect.pathname === "/auth") {
                // Fetch follows sign-in redirects to HTML, hiding the loss of access
                // from clients after transient failures. A configured public origin
                // can differ from the reverse proxy's internal request origin.
                const response = NextResponse.json(
                    { error: "Sign in to continue" },
                    { status: 401 },
                );
                applyMissingHeaders(response, securityResponse);

                return response;
            }
        }
        applyMissingHeaders(authResult, securityResponse);

        return authResult;
    }

    return securityResponse;
};

// next-auth's middleware type is bound to its own Next peer instance, so
// normalize it to the Next proxy shape used by this app before invoking it.
const runAuthMiddleware = authMiddleware as unknown as (
    request: NextRequest,
    event: NextFetchEvent,
) => ReturnType<NextProxy>;

export const proxy: NextProxy = async (request, event) => {
    const { token: csrfToken } = resolvePortalCsrfToken(
        request.cookies.get(CSRF_COOKIE_NAME)?.value,
    );
    const requestHeaders = portalCsrfRequestHeaders(request.headers, csrfToken);
    // Forward the current URL to server components without reflecting it in the response.
    requestHeaders.set("x-url", request.nextUrl.toString());

    const [noseconeResponse, authResult] = await Promise.all([
        securityHeaders(),
        // Setup must load before an account exists; core guards its status and
        // mutations independently. Keep the exemption exact, like readiness.
        request.nextUrl.pathname === "/health" ||
        request.nextUrl.pathname === "/setup"
            ? undefined
            : runAuthMiddleware(request, event),
    ]);
    const securityResponse = NextResponse.next({
        request: {
            headers: requestHeaders,
        },
    });

    noseconeResponse.headers.forEach((value, key) => {
        if (key.toLowerCase() === "x-middleware-next") {
            return;
        }

        securityResponse.headers.set(key, value);
    });

    const deferredLaunchRewrite = resolveDeferredLaunchProxyRewrite(
        request.nextUrl.pathname,
    );

    if (deferredLaunchRewrite) {
        const response = rewriteToSecurityPage(
            request,
            deferredLaunchRewrite.pathname,
            deferredLaunchRewrite.status,
            requestHeaders,
        );
        applySecurityHeadersToRewrite(securityResponse, response);
        applyPrivateNoStoreHeaders(response);
        applyPortalCsrfCookie(response, request, csrfToken);

        return response;
    }

    const response = await Promise.resolve(
        resolveResponse(authResult, securityResponse, request),
    ).then(async (response) => {
        if (shouldApplyPrivateNoStore(request.nextUrl.pathname)) {
            applyPrivateNoStoreHeaders(response);
        }

        applyLaunchSecurityHeaders(response as NextResponse);

        return response;
    });

    if (shouldApplyPrivateNoStore(request.nextUrl.pathname)) {
        applyPrivateNoStoreHeaders(response);
    }

    // Drop the "x-powered-by" header
    response.headers.delete("x-powered-by");

    // Allow the browser profiler only on configured builds. Core supplies the live sampling policy
    if (
        process.env.STASH_SENTRY_APP_DSN &&
        process.env.STASH_IS_ANONYMOUS_TELEMETRY_ENABLED !== "false"
    )
        response.headers.set("Document-Policy", "js-profiling");

    applyPortalCsrfCookie(response, request, csrfToken);

    return response;
};

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        "/((?!_next|health|manifest\\.json$|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        // Skip the error pages
        "/error-pages(.*)",
        // Skip the not found page
        "/not-found(.*)",
        // Always run for API routes
        "/(api|trpc)(.*)",
    ],
};

const rewriteToSecurityPage = (
    request: NextRequest,
    pathname: string,
    status: number,
    requestHeaders?: Headers,
) =>
    NextResponse.rewrite(new URL(pathname, request.url), {
        request: requestHeaders ? { headers: requestHeaders } : undefined,
        status,
    });

const _rewriteToAutomatedTrafficPage = (request: NextRequest) =>
    rewriteToSecurityPage(request, "/error-pages/automated-traffic", 403);

const copyResponseHeaders = (source: NextResponse, target: NextResponse) => {
    source.headers.forEach((value, key) => {
        const normalizedKey = key.toLowerCase();

        if (
            normalizedKey !== "set-cookie" &&
            !normalizedKey.startsWith("x-middleware-")
        ) {
            target.headers.set(key, value);
        }
    });
};

const applyLaunchSecurityHeaders = (response: NextResponse) => {
    applyPortalContentSecurityPolicy(response);
};

const applySecurityHeadersToRewrite = (
    source: NextResponse,
    target: NextResponse,
) => {
    copyResponseHeaders(source, target);
    applyLaunchSecurityHeaders(target);
};
