import path from "node:path";
import { config } from "@repo/next-config";
import { withLogging, withSentry } from "@repo/observability/next-config";
import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

let nextConfig: NextConfig = withLogging({
    ...config,
    distDir: process.env.STASH_NEXT_DIST_DIR || ".next",
    typescript: { ignoreBuildErrors: false },
    outputFileTracingRoot: path.resolve(__dirname, "../.."),
    serverExternalPackages: [
        "@react-pdf/renderer",
        "@sentry/profiling-node",
        "@sentry/node-cpu-profiler",
    ],
    turbopack: {},
    experimental: {
        ...(config.experimental ?? {}),
        useTypeScriptCli: true,
    },
    images: {
        ...config.images,
        remotePatterns: [
            ...(config.images?.remotePatterns ?? []),
            ...(!isProduction
                ? [
                      {
                          hostname: "localhost",
                          protocol: "http" as const,
                      },
                  ]
                : []),
            {
                hostname: "*.aura.lan.creditcorp.com.au",
                protocol: "https",
            },
            {
                hostname: "use.typekit.net",
                protocol: "https",
                pathname: "pku7ymk.css",
            },
            {
                hostname: "cdn.jsdelivr.net",
                protocol: "https",
                pathname: "gh/lipis/flag-icons/**",
            },
            {
                hostname: "tiles.openfreemap.org",
                protocol: "https",
            },
        ],
    },
});

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    nextConfig = withSentry(nextConfig);
}

export default nextConfig;
