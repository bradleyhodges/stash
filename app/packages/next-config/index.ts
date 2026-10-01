import withBundleAnalyzer from "@next/bundle-analyzer";
import type { NextConfig } from "next";

const enableTurbopack = process.env.NEXT_TURBOPACK === "true";
const isProduction = process.env.NODE_ENV === "production";

export const config: NextConfig = {
    allowedDevOrigins: [
        "portal.localhost",
        "*.portal.localhost",
        "catalyst.localhost",
        "*.catalyst.localhost",
        "sidecar.localhost",
        "*.sidecar.localhost",
        "aura.localhost",
        "*.aura.localhost",
    ],
    images: {
        formats: ["image/avif", "image/webp"],
        remotePatterns: [
            {
                protocol: "https",
                hostname: "aura.lan.creditcorp.com.au",
            },
            {
                protocol: "https",
                hostname: "sidecar.lan.creditcorp.com.au",
            },
            {
                protocol: "https",
                hostname: "portal.lan.creditcorp.com.au",
            },
            {
                protocol: "https",
                hostname: "catalyst.lan.creditcorp.com.au",
            },
            {
                protocol: "https",
                hostname: "*.lan.creditcorp.com.au",
            },
            {
                protocol: "https",
                hostname: "*.creditcorp.com.au",
            },
            {
                protocol: "https",
                hostname: "icon.horse",
            },
            ...(!isProduction
                ? [
                      {
                          protocol: "https" as const,
                          hostname: "aura.localhost",
                      },
                      {
                          protocol: "https" as const,
                          hostname: "catalyst.localhost",
                      },
                      {
                          protocol: "https" as const,
                          hostname: "sidecar.localhost",
                      },
                      {
                          protocol: "https" as const,
                          hostname: "portal.localhost",
                      },
                  ]
                : []),
        ],
        qualities: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    },
    // Keep experimental defined so consumers can safely spread it.
    experimental: {
        clientTraceMetadata: ["sentry-trace", "baggage"],
        serverActions: {
            allowedOrigins: [
                "*.aura.localhost",
                "*.lan.creditcorp.com.au",
                "*.creditcorp.com.au",
                "*.catalyst.lan.creditcorp.com.au",
                "*.sidecar.lan.creditcorp.com.au",
                "*.portal.lan.creditcorp.com.au",
                "*.catalyst.localhost",
                "*.sidecar.localhost",
                "*.portal.localhost",
            ],
        },
    },
    logging: {
        fetches: {
            fullUrl: true,
        },
    },
    // Opt-in to Turbopack only when explicitly requested to avoid
    // unexpected crashes from the default build path.
    ...(enableTurbopack ? { turbopack: {} } : {}),
    // This is required to support PostHog trailing slash API requests
    skipTrailingSlashRedirect: true,
    // Ignore build errors
    typescript: {
        ignoreBuildErrors: true,
    },
    // Turn off the powered-by header
    poweredByHeader: false,
    // Disable production source maps
    productionBrowserSourceMaps: false,
};

export const withAnalyzer = (sourceConfig: NextConfig): NextConfig =>
    withBundleAnalyzer()(sourceConfig);
