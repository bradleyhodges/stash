import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        alias: { "@": fileURLToPath(new URL("../../", import.meta.url)) },
    },
    oxc: { jsx: { runtime: "automatic", importSource: "react" } },
    test: { include: ["lib/finance/*.test.ts"] },
});
