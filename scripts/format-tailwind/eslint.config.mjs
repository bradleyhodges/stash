import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import stylistic from "@stylistic/eslint-plugin";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import tseslint from "typescript-eslint";

// Resolve the repository root independently of the current
// working directory.
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig(
    // 1. Global ignores.
    globalIgnores([
        "**/.next/**",
        "**/.turbo/**",
        "**/node_modules/**",
        "**/coverage/**",
        "**/dist/**",
        "**/build/**",
        "**/out/**",
        "**/next-env.d.ts",
        "**/*.tsbuildinfo",
    ]),

    // 2. Base JavaScript correctness rules.
    js.configs.recommended,

    // 3. Next.js, React, React Hooks and Core Web Vitals.
    ...nextVitals,

    // 4. TypeScript-specific, type-aware linting.
    {
        files: ["**/*.{ts,tsx,mts,cts}"],

        extends: [
            tseslint.configs.recommendedTypeChecked,
            tseslint.configs.stylisticTypeChecked,
        ],

        languageOptions: {
            parserOptions: {
                projectService: true,
                tsconfigRootDir: repoRoot,
            },
        },

        rules: {
            // Prefer the TypeScript-aware implementation.
            "no-unused-vars": "off",

            "@typescript-eslint/no-unused-vars": [
                "warn",
                {
                    argsIgnorePattern: "^_",
                    varsIgnorePattern: "^_",
                    caughtErrorsIgnorePattern: "^_",
                },
            ],

            // Enforce type-only imports, preserving inline
            // type specifiers where appropriate.
            "@typescript-eslint/consistent-type-imports": [
                "error",
                {
                    prefer: "type-imports",
                    fixStyle: "inline-type-imports",
                },
            ],
        },
    },

    // 5. Repository-wide custom rules.
    {
        files: ["**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"],

        plugins: {
            "@stylistic": stylistic,
            "simple-import-sort": simpleImportSort,
        },

        settings: {
            next: {
                rootDir: ["apps/web/", "apps/api/"],
            },
        },

        rules: {
            // Import organisation.
            "simple-import-sort/imports": "error",
            "simple-import-sort/exports": "error",

            "no-duplicate-imports": [
                "error",
                {
                    allowSeparateTypeImports: true,
                },
            ],

            // React / Next.js.
            "react/react-in-jsx-scope": "off",
            "react/no-unescaped-entities": "off",

            // Prefer function expressions / arrow functions.
            "func-style": ["error", "expression"],

            // Require a blank line before return statements.
            "@stylistic/padding-line-between-statements": [
                "error",
                {
                    blankLine: "always",
                    prev: "*",
                    next: "return",
                },
            ],

            // General code quality.
            eqeqeq: ["error", "always"],
            "no-debugger": "error",
            "no-var": "error",
            "prefer-const": "error",
        },
    },

    // 6. Prettier must be last.
    //
    // Automatically formats code with eslint --fix and
    // disables stylistic rules that conflict with Prettier.
    prettierRecommended,
);
