// doctor.config.ts
import { defineConfig } from "react-doctor/api";

export default defineConfig({
    projects: [
        "apps/web",
        "@repo/auth",
        "@repo/design-system",
        "@repo/email",
        "@repo/next-config",
        "@repo/redbark",
        "@repo/seo",
    ],
    categories: {
        "Next.js": "error",
        Security: "error",
        Performance: "warn",
    },
    rules: {
        "react-doctor/nextjs-missing-metadata": "off",
        "react-doctor/nextjs-no-redirect-in-try-catch": "error",
        "react-doctor/no-array-index-as-key": "warn",
        "react-doctor/no-derived-state": "error",
    },
    ignore: {
        files: [".cache/**", ".data/**"],
    },
});
