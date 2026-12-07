import type { NextConfig } from "next";

export { NEXT_CONFIG as config };

const ENABLE_TURBOPACK = process.env.NEXT_TURBOPACK === "true";

const IS_PRODUCTION = process.env.NODE_ENV === "production";

const NEXT_CONFIG: NextConfig = {
    allowedDevOrigins: ["web.stash.localhost", "*.stash.localhost"],
    images: {
        formats: ["image/avif", "image/webp"],
        remotePatterns: [
            {
                protocol: "https",
                hostname: "icon.horse",
            },
            ...(!IS_PRODUCTION
                ? [
                      {
                          protocol: "https" as const,
                          hostname: "web.stash.localhost",
                      },
                  ]
                : []),
        ],
        qualities: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    },
    // Keep experimental defined so consumers can safely spread it
    experimental: {
        clientTraceMetadata: ["sentry-trace", "baggage"],
        serverActions: {
            allowedOrigins: ["*.stash.localhost", "web.stash.localhost"],
        },
    },
    // Only enable Turbopack when the deployment explicitly requests it
    ...(ENABLE_TURBOPACK ? { turbopack: {} } : {}),
    // Preserve trailing slashes in PostHog API requests
    skipTrailingSlashRedirect: true,
    poweredByHeader: false,
    productionBrowserSourceMaps: false,
};
