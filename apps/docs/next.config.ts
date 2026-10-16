import { config } from "@repo/next-config";
import { withLogging, withSentry } from "@repo/observability/next-config";
import type { NextConfig } from "next";
import nextra from "nextra";

const withNextra = nextra({
    contentDirBasePath: "/",
});

let nextConfig = withLogging({
    ...config,
    distDir: process.env.STASH_NEXT_DIST_DIR || ".next",
    typescript: { ignoreBuildErrors: false },
    // Nextra 4.x is unstable under Turbopack in Next 16. Force webpack for the
    // docs app to avoid the fs.readFile crash in Nextra's twoslash loader.
    experimental: {
        ...(config.experimental ?? {}),
        useTypeScriptCli: true,
    },
    skipTrailingSlashRedirect: true,
    output: process.env.GITHUB_ACTION ? "export" : undefined,
    turbopack: undefined
}) as NextConfig;

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    nextConfig = withSentry(nextConfig);
}

export default withNextra(nextConfig);
