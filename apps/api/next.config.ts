import { fileURLToPath } from "node:url";
import { config } from "@repo/next-config";
import { withLogging, withSentry } from "@repo/observability/next-config";
import type { NextConfig } from "next";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

let nextConfig: NextConfig = withLogging({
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
});

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    nextConfig = withSentry(nextConfig);
}

export default nextConfig;
