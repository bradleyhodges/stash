/**
 * @file Declarative configuration for `pnpm format`.
 *
 * This is the only file most contributors will need to touch: add a target
 * to a scope, point a target at its Tailwind entry stylesheet, or adjust the
 * file types and generated directories that are never formatted.
 *
 * All paths are relative to the repository root and use forward slashes.
 */

/**
 * @typedef {object} TargetDefinition
 * @property {string} name
 *           Directory of the target, relative to its scope directory.
 * @property {string} [stylesheet]
 *           Tailwind CSS v4 entry stylesheet used to sort (and canonicalise)
 *           classes in this target. Defaults to the `tailwindStylesheet`
 *           declared in `prettier.config.cjs`.
 */

/**
 * @typedef {object} ScopeDefinition
 * @property {string} directory   Scope directory, relative to the root.
 * @property {string} description Short description shown in `--help`.
 * @property {readonly TargetDefinition[]} [targets]
 *           Explicit targets. Targets that are absent from the checkout (for
 *           example private sub-repositories in CI) are skipped with a notice.
 * @property {{ markers: readonly string[] }} [discover]
 *           Discover every direct sub-directory containing one of `markers`
 *           instead of listing targets explicitly. Hidden directories,
 *           `node_modules`, and directories matched by the scope's
 *           `.gitignore` are excluded.
 */

/**
 * Formatting scopes, in execution order. The keys are what developers pass
 * on the command line (`pnpm format apps workers`).
 *
 * @type {Readonly<Record<string, ScopeDefinition>>}
 */
export const SCOPES = Object.freeze({
    apps: {
        directory: "apps",
        description: "Next.js and Mintlify applications",
        targets: [
            { name: "web", stylesheet: "apps/web/app/styles.css" },
            { name: "docs" },
            { name: "pro" },
        ],
    },
    packages: {
        directory: "packages",
        description: "Shared workspace packages",
        targets: [
            {
                name: "design-system",
                stylesheet: "packages/design-system/styles/globals.css",
            },
            { name: "email/templates" },
        ],
    },
    workers: {
        directory: "workers",
        description: "Cloudflare Workers (discovered automatically)",
        discover: {
            markers: [
                "package.json",
                "wrangler.jsonc",
                "wrangler.json",
                "wrangler.toml",
            ],
        },
    },
});

/**
 * Friendly aliases accepted on the command line.
 *
 * @type {Readonly<Record<string, string>>}
 */
export const SCOPE_ALIASES = Object.freeze({
    app: "apps",
    package: "packages",
    pkg: "packages",
    pkgs: "packages",
    worker: "workers",
});

/** Prettier configuration used for every target. */
export const PRETTIER_CONFIG = "scripts/format-tailwind/prettier.config.cjs";

/** File extensions handed to Prettier (case-insensitive). */
export const EXTENSIONS = Object.freeze([".js", ".jsx", ".ts", ".tsx", ".css"]);

/**
 * Ignore files honoured while walking a target. They are read from the
 * scope directory down to the target, and from any nested directory, with
 * standard `.gitignore` semantics (deeper files win, negations supported).
 */
export const IGNORE_FILES = Object.freeze([".gitignore", ".prettierignore"]);

/**
 * Paths that are never formatted, relative to each target, in `.gitignore`
 * syntax. These are VCS metadata, dependencies, and generated output: tools
 * regenerate them, so formatting them is wasted work and churns diffs.
 */
export const DEFAULT_IGNORES = Object.freeze([
    // Version control metadata (mirrors Prettier's built-in exclusions).
    ".git/",
    ".hg/",
    ".jj/",
    ".sl/",
    ".svn/",

    // Dependencies.
    "node_modules/",

    // Build output and tool caches.
    ".basehub/",
    ".cache/",
    ".content-collections/",
    ".mintlify/",
    ".next/",
    ".react-email/",
    ".turbo/",
    ".vercel/",
    ".wrangler/",
    "build/",
    "coverage/",
    "dist/",
    "storybook-static/",

    // Generated or minified files.
    "*.min.css",
    "*.min.js",
    "next-env.d.ts",
    "worker-configuration.d.ts",
]);

/**
 * Files larger than this are skipped. Hand-written source is far smaller;
 * anything bigger is almost certainly generated or vendored, and formatting
 * it is slow and noisy. Matches Biome's default `files.maxSize`.
 */
export const MAX_FILE_BYTES = 1024 * 1024;

/** Files formatted concurrently unless `--concurrency` says otherwise. */
export const DEFAULT_CONCURRENCY = 8;

/** Location of the Prettier result cache, relative to the root. */
export const CACHE_FILE = "node_modules/.cache/format-tailwind/prettier.json";

/**
 * Biome invocation. Biome runs after Prettier so that its safe and unsafe
 * fixes (import organisation, lint fixes) have the final say on everything
 * except Tailwind class order.
 */
export const BIOME = Object.freeze({
    /** Arguments used in write mode (the default). */
    writeArgs: Object.freeze(["--write", "--unsafe"]),

    /** Arguments used in every mode. */
    commonArgs: Object.freeze([
        "--skip-parse-errors",
        "--no-errors-on-unmatched",
    ]),

    /**
     * Rules disabled for this run. Biome's `useTailwindSortedClasses` approximates
     * Tailwind's order without loading the project's theme, so it disagrees
     * with `prettier-plugin-tailwindcss` and would silently undo the sort
     * that this script exists to apply.
     */
    skip: Object.freeze(["nursery/useTailwindSortedClasses"]),

    /** Hard upper bound for a Biome run before it is terminated. */
    timeoutMs: 10 * 60 * 1000,
});
