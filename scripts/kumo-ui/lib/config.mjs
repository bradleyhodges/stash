/**
 * @file Declarative configuration for `pnpm bump-kumo-ui`.
 *
 * Everything that describes *what* is synchronised (the upstream package,
 * which source folders are mirrored, where they land, which files are never
 * copied) lives here so the behavioural modules stay generic. All paths are
 * POSIX-style and relative to the repository root unless stated otherwise.
 */

/** npm package whose versions drive the sync. */
export const PACKAGE_NAME = "@cloudflare/kumo";

/** Git repository that hosts the package's source. */
export const REPOSITORY_URL = "https://github.com/cloudflare/kumo.git";

/** Directory inside the upstream repository that holds the source. */
export const UPSTREAM_SOURCE_PATH = "packages/kumo/src";

/**
 * Build the upstream git tag for a package version.
 *
 * @param {string} version - Exact semantic version.
 * @returns {string} e.g. `@cloudflare/kumo@2.17.0`.
 */
export const tagFor = (version) => `${PACKAGE_NAME}@${version}`;

/** Upstream directories (relative to the source path) that are mirrored. */
export const INCLUDE_ROOTS = Object.freeze([
    "components",
    "blocks",
    "utils",
    "primitives",
    "registry",
    "styles",
]);

/** Individual upstream files at the source root that are mirrored. */
export const INCLUDE_ROOT_FILES = Object.freeze(["index.ts"]);

/**
 * Upstream directories whose immediate children are independent units
 * (one component per folder). A new upstream file is only added
 * automatically when its unit is already installed locally.
 */
export const COLLECTION_ROOTS = Object.freeze(
    new Set(["components", "blocks", "primitives"]),
);

/** File-name patterns that are never mirrored. */
export const EXCLUDED_FILE_PATTERNS = Object.freeze([
    /\.test\.[cm]?[jt]sx?$/,
    /\.spec\.[cm]?[jt]sx?$/,
    /\.type-spec\./,
    /\.stories\.[cm]?[jt]sx?$/,
]);

/** Directory names whose contents are never mirrored (test fixtures). */
export const EXCLUDED_DIRECTORY_NAMES = Object.freeze(
    new Set([
        "__screenshots__",
        "__snapshots__",
        "__tests__",
        "__fixtures__",
        "__mocks__",
    ]),
);

/** Exact file names that are never mirrored. */
export const EXCLUDED_FILE_NAMES = Object.freeze(new Set(["AGENTS.md"]));

/** Human-readable form of the exclusions, recorded in the manifest. */
export const EXCLUDE_DESCRIPTION = Object.freeze([
    "*.test.*",
    "*.spec.*",
    "*.type-spec.*",
    "*.stories.*",
    "AGENTS.md",
    "__screenshots__/, __snapshots__/, __tests__/, __fixtures__/, __mocks__/",
    "binary files",
]);

/** Local directory that receives the mirrored source. */
export const TARGET_PATH = "packages/design-system/components/kumo";

/** Manifest file (inside the target) that records the sync state. */
export const MANIFEST_NAME = ".kumo-sync.json";

/** Review workspace (inside the target) for conflicts; never committed. */
export const WORKSPACE_NAME = ".kumo-incoming";

/** Persistent cache for upstream snapshots, formatter output and backups. */
export const CACHE_PATH = "node_modules/.cache/kumo-sync";

/**
 * Prettier configuration used to normalise upstream source into the house
 * style before merging. Shared with `pnpm format` so both agree byte for
 * byte; when it is missing the sync falls back to Biome alone.
 */
export const PRETTIER_CONFIG_PATH =
    "scripts/format-tailwind/prettier.config.cjs";

/** Biome configuration at the repository root. */
export const BIOME_CONFIG_NAMES = Object.freeze(["biome.json", "biome.jsonc"]);

/** Extensions the normaliser formats; everything else is compared as-is. */
export const NORMALISABLE_EXTENSIONS = Object.freeze(
    new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".json"]),
);

/** Upper bound for any file the sync will read or normalise. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Network and process time budgets, in milliseconds. */
export const TIMEOUTS = Object.freeze({
    registry: 15_000,
    gitNetwork: 180_000,
    gitLocal: 30_000,
    formatter: 30_000,
});

/** Retry budgets for operations that can fail transiently. */
export const RETRIES = Object.freeze({
    registry: 3,
    gitNetwork: 2,
});

/** How many timestamped backups to keep under the cache directory. */
export const BACKUPS_TO_KEEP = 5;

/** Schema version written to the manifest. */
export const MANIFEST_SCHEMA_VERSION = 2;

/** Schema version of cached upstream snapshots (bump to invalidate). */
export const SNAPSHOT_SCHEMA_VERSION = 1;

/** Minimum supported Node.js version (matches the root `engines` field). */
export const MINIMUM_NODE = Object.freeze([22, 19, 0]);

/** Process exit codes. */
export const EXIT = Object.freeze({
    ok: 0,
    failure: 1,
    usage: 2,
    conflicts: 3,
    interrupted: 130,
});
