import { fileURLToPath } from "node:url";
import { config } from "@repo/next-config";
import { withLogging } from "@repo/observability/next-config";
import type { NextConfig } from "next";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

const nextConfig: NextConfig = withLogging({
    ...config,
    distDir: process.env.STASH_NEXT_DIST_DIR || ".next",
    typescript: { ignoreBuildErrors: false },
    outputFileTracingRoot: repoRoot,
    serverExternalPackages: [
        ...(config.serverExternalPackages ?? []),
        "@sentry/profiling-node",
        "@sentry/node-cpu-profiler",
    ],
    turbopack: {
        ...(config.turbopack ?? {}),
        root: repoRoot,
    },
    output: "standalone",
    poweredByHeader: false,
    compress: true,
});

export default nextConfig;
