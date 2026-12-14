import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
    oxc: { jsx: { runtime: "automatic", importSource: "react" } },
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./", import.meta.url)),
            "@repo/design-system": fileURLToPath(
                new URL("../../packages/design-system", import.meta.url),
            ),
            "@repo/seo": fileURLToPath(
                new URL("../../packages/seo", import.meta.url),
            ),
            "@repo/dayjs": fileURLToPath(
                new URL("../../packages/dayjs/index.ts", import.meta.url),
            ),
        },
    },
    test: {
        environment: "jsdom",
        // Reuse jsdom workers here while the Next.js server tests run in separate processes
        pool: "vmThreads",
        setupFiles: ["./lib/components/setup.ts"],
        include: ["lib/components/*.test.tsx"],
    },
});
