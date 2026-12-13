import type { NextResponse } from "next/server";

const PORTAL_CSP_REPORT_ONLY_HEADER = "Content-Security-Policy-Report-Only";
const PORTAL_CSP_HEADER = "Content-Security-Policy";
const ENFORCED_POLICY =
    "base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

const DIRECTIVES: readonly [string, readonly string[]][] = [
    ["default-src", ["'self'"]],
    ["base-uri", ["'self'"]],
    ["object-src", ["'none'"]],
    ["frame-ancestors", ["'none'"]],
    ["form-action", ["'self'"]],
    [
        "script-src",
        [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            "https://challenges.cloudflare.com",
            "https://js.stripe.com",
            "https://maps.googleapis.com",
            "https://maps.gstatic.com",
            "https://vercel.live",
            "https://www.googletagmanager.com",
        ],
    ],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    [
        "img-src",
        [
            "'self'",
            "blob:",
            "data:",
            "https://*.stripe.com",
            "https://maps.googleapis.com",
            "https://maps.gstatic.com",
            "https://www.google-analytics.com",
        ],
    ],
    ["font-src", ["'self'", "data:"]],
    [
        "connect-src",
        [
            "'self'",
            "https://basemaps.cartocdn.com",
            "https://*.betterstackdata.com",
            "https://*.ingest.de.sentry.io",
            "https://*.ingest.sentry.io",
            "https://*.ingest.us.sentry.io",
            "https://*.sentry.io",
            "https://*.vercel-insights.com",
            "https://api.stripe.com",
            "https://challenges.cloudflare.com",
            "https://in.logtail.com",
            "https://m.stripe.network",
            "https://maps.googleapis.com",
            "https://places.googleapis.com",
            "https://r.stripe.com",
            "https://tiles.basemaps.cartocdn.com",
            "https://vitals.vercel-insights.com",
            "https://vercel.live",
        ],
    ],
    [
        "frame-src",
        [
            "'self'",
            "https://challenges.cloudflare.com",
            "https://hooks.stripe.com",
            "https://js.stripe.com",
            "https://vercel.live",
        ],
    ],
    ["worker-src", ["'self'", "blob:"]],
    ["media-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["upgrade-insecure-requests", []],
];

const createPortalContentSecurityPolicy = () =>
    DIRECTIVES.map(([directive, sources]) =>
        sources.length > 0 ? `${directive} ${sources.join(" ")}` : directive,
    ).join("; ");

/** Enforce built-in restrictions while collecting compatibility reports for broader rules. */
export const applyPortalContentSecurityPolicy = (response: NextResponse) => {
    if (process.env.NODE_ENV !== "production") {
        return;
    }

    response.headers.set(PORTAL_CSP_HEADER, ENFORCED_POLICY);
    response.headers.set(
        PORTAL_CSP_REPORT_ONLY_HEADER,
        createPortalContentSecurityPolicy(),
    );
};
