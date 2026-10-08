import { middleware as authMiddleware } from "@repo/auth";
import { noseconeMiddleware, noseconeOptions } from "@repo/security/middleware";
import type { NextFetchEvent, NextProxy, NextRequest } from "next/server";

// Initialise the security headers middleware
const securityHeaders = noseconeMiddleware(noseconeOptions);

const PUBLIC_CACHE_PATH_PREFIXES = [
    "/auth",
    "/api/auth/callback",
    "/health",
    "/healthz",
    "/monitoring",
    "/error-pages",
    "/not-found",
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
        if (!response.headers.has(key)) {
            response.headers.set(key, value);
        }
    });
};

const resolveResponse = (
    authResult: ProxyResult,
    securityResponse: Response,
) => {
    if (authResult instanceof Response) {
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
    const [securityResponse, authResult] = await Promise.all([
        securityHeaders(),
        runAuthMiddleware(request, event),
    ]);
    const response = resolveResponse(authResult, securityResponse);

    if (shouldApplyPrivateNoStore(request.nextUrl.pathname)) {
        applyPrivateNoStoreHeaders(response);
    }

    const url = new URL(request.nextUrl.toString());

    // Add the url to the response
    response.headers.set("x-url", url.toString());

    // Instruct the browser to send device model hints
    response.headers.set("Accept-CH", "Sec-CH-UA-Model");
    response.headers.set("Vary", "Sec-CH-UA-Model");

    // Drop the "x-powered-by" header
    response.headers.delete("x-powered-by");

    return response;
};

export const config = {
    matcher: [
        // Skip Next.js internals and all static files, unless found in search params
        "/((?!_next|monitoring(?:/.*)?$|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
        // Skip the error pages
        "/error-pages(.*)",
        // Skip the not found page
        "/not-found(.*)",
        // Always run for API routes
        "/(api|trpc)(.*)",
    ],
};
