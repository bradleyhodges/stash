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
        rules: [
            "react-doctor/supabase-rls-policy-risk",
            "no-unguarded-browser-global-in-render-or-hook-init",
            "dangerous-html-sink",
            "react-doctor/only-export-components",
            "no-prevent-default",
            "nextjs-no-client-side-redirect",
        ],
    },
});
