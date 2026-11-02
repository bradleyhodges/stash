const path = require("node:path");

/**
 * Default Tailwind CSS v4 entry stylesheet: the design system's theme.
 *
 * Both Tailwind plugins must load the project's real theme. Without it they
 * fall back to stock Tailwind, which sorts custom utilities (e.g.
 * `bg-kumo-base`) as unknown classes and, worse, lets the canonicaliser
 * rewrite `rounded-[0.5rem]` to `rounded-lg` even though this repository
 * redefines `--radius-lg` as `var(--radius)`.
 *
 * Individual targets can point at their own entry stylesheet via the
 * `stylesheet` field in `config.mjs`.
 */
const TAILWIND_STYLESHEET = path.join(
    __dirname,
    "../../packages/design-system/styles/globals.css",
);

/** @type {import('prettier').Config & import('prettier-plugin-tailwindcss').PluginOptions & Record<string, unknown>} */
module.exports = {
    tabWidth: 4,
    useTabs: false,
    semi: true,
    singleQuote: false,
    jsxSingleQuote: false,
    quoteProps: "as-needed",

    // The canonicaliser must be listed last: it rewrites classes first and
    // then delegates to prettier-plugin-tailwindcss for sorting.
    plugins: [
        "prettier-plugin-tailwindcss",
        "prettier-plugin-tailwindcss-canonical-classes",
    ],
    tailwindStylesheet: TAILWIND_STYLESHEET,
    tailwindcssCanonicalStylesheet: TAILWIND_STYLESHEET,

    // Sort classes in the same places Biome's useSortedClasses rule used to.
    tailwindAttributes: ["classList"],
    tailwindFunctions: ["clsx", "cva", "tw", "cn"],

    trailingComma: "all",
    bracketSpacing: true,
    bracketSameLine: false,
    arrowParens: "always",
    endOfLine: "lf",
    printWidth: 80,
    singleAttributePerLine: false,
};
