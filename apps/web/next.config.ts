import path from "node:path";

import { config } from "@repo/next-config";
import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
    ...config,
    // The release builder uploads and removes the browser maps before packaging
    productionBrowserSourceMaps: process.env.STASH_RELEASE_MAPS === "1",
    distDir: process.env.STASH_NEXT_DIST_DIR || ".next",
    typescript: { ignoreBuildErrors: false },
    serverExternalPackages: [
        "@react-pdf/renderer",
        "@sentry/profiling-node",
        "@sentry/node-cpu-profiler",
    ],
    turbopack: {},
    experimental: {
        ...(config.experimental ?? {}),
        useTypeScriptCli: true,
        // Lets logged server stacks resolve to source files and lines in production.
        serverSourceMaps: true,
        optimizePackageImports: [
            "@base-ui/react",
            "@repo/design-system",
            "@repo/database",
            "@repo/shared",
            "@repo/security",
            "@repo/dayjs",
            "lodash-es",
        ],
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
    output: "standalone",
    // The build command must execute from apps/web.
    // Include shared monorepo packages in output tracing.
    outputFileTracingRoot: path.resolve(__dirname, "../.."),
    poweredByHeader: false,
    compress: true,
};

export default nextConfig;
