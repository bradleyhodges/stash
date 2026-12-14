import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
    oxc: { jsx: { runtime: "automatic", importSource: "react" } },
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./", import.meta.url)),
            "@repo/auth/origin": fileURLToPath(
                new URL("../../packages/auth/origin.ts", import.meta.url),
            ),
            "@repo/design-system": fileURLToPath(
                new URL("../../packages/design-system", import.meta.url),
            ),
            "@repo/auth": fileURLToPath(
                new URL("../../packages/auth/index.ts", import.meta.url),
            ),
            "@repo/database": fileURLToPath(
                new URL("../../packages/database/", import.meta.url),
            ),
            "@repo/observability/error": fileURLToPath(
                new URL(
                    "../../packages/observability/error.ts",
                    import.meta.url,
                ),
            ),
        },
    },
    test: {
        env: { STASH_ENCRYPTION_KEY: "09".repeat(32) },
        include: [
            "app/api/auth/*/route.test.mts",
            "lib/{auth,wealth,transactions,finance,income,notifications,instance-config}/*.test.ts",
        ],
        pool: "vmThreads",
    },
});
