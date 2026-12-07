import { defineConfig } from "vitest/config";
import webConfig from "../../vitest.config.mts";

export default defineConfig({
    ...webConfig,
    test: {
        ...webConfig.test,
        include: ["lib/finance/*.test.ts"],
    },
});
