/**
 * @file The sync manifest (`.kumo-sync.json`): what was synced, and — per
 * file — which upstream version each local file is reconciled against.
 *
 * Schema v2 records a base version *per file*. That is what makes partial
 * syncs safe: a file left untouched because of a conflict keeps its old
 * base, so the upstream changes it skipped are offered again next time
 * instead of being silently lost (the v1 single-version manifest could not
 * express this).
 *
 * The `ignore` list records upstream paths you removed locally; they are
 * never re-created. Entries can be exact paths or globs (`components/x/**`)
 * and may be edited by hand.
 */

import {
    EXCLUDE_DESCRIPTION,
    INCLUDE_ROOT_FILES,
    INCLUDE_ROOTS,
    MANIFEST_SCHEMA_VERSION,
    PACKAGE_NAME,
    REPOSITORY_URL,
    TARGET_PATH,
    UPSTREAM_SOURCE_PATH,
} from "./config.mjs";
import {
    globToRegExp,
    parseSemver,
    readTextIfExists,
    ToolError,
    writeFileAtomic,
} from "./utils.mjs";

/**
 * @typedef {object} FileRecord
 * @property {string} base        Upstream version the file is reconciled with.
 * @property {boolean} [conflict] Written with conflict markers; must be
 *                                resolved before the next sync.
 */

/**
 * @typedef {object} Manifest
 * @property {number} schemaVersion
 * @property {string} version             Version targeted by the last sync.
 * @property {string} tag
 * @property {string} commit
 * @property {string[]} ignore            Paths/globs never synced.
 * @property {Record<string, FileRecord>} files  Tracked files.
 * @property {string} updatedAt
 * @property {boolean} legacy             Loaded from a v1 manifest; `files`
 *                                        must be derived from the snapshot.
 */

/**
 * Validate a relative path recorded in the manifest.
 *
 * @param {string} value - Candidate path.
 * @returns {boolean} `true` when safe and well-formed.
 */
const isSafeRelative = (value) =>
    typeof value === "string" &&
    value.length > 0 &&
    !value.startsWith("/") &&
    !value.includes("\\") &&
    !value.includes("\0") &&
    !value
        .split("/")
        .some(
            (segment) => segment === ".." || segment === "" || segment === ".",
        );

/**
 * Read and validate the manifest, migrating v1 on the fly.
 *
 * @param {string} file - Absolute manifest path.
 * @returns {Promise<Manifest | null>} Manifest, or `null` when absent.
 * @throws {ToolError} When the manifest is malformed.
 */
export const readManifest = async (file) => {
    const raw = await readTextIfExists(file);

    if (raw === null) return null;

    /** @type {any} */
    let data;

    try {
        data = JSON.parse(raw);
    } catch (error) {
        throw new ToolError(`${file} is not valid JSON.`, {
            hint: "Fix or restore it from git (`git checkout -- <path>`).",
            cause: error,
        });
    }

    if (!data || typeof data !== "object")
        throw new ToolError(`${file} is not an object.`);

    if (data.package && data.package !== PACKAGE_NAME)
        throw new ToolError(
            `${file} tracks ${data.package}, not ${PACKAGE_NAME}.`,
        );

    if (!parseSemver(data.version))
        throw new ToolError(`${file} has an invalid "version".`);

    const schema = data.schemaVersion ?? 1;

    if (schema > MANIFEST_SCHEMA_VERSION)
        throw new ToolError(
            `${file} was written by a newer version of this script (schema ${schema}).`,
            {
                hint: "Pull the latest scripts/kumo-ui before syncing.",
            },
        );

    const ignore = Array.isArray(data.ignore) ? data.ignore : [];

    for (const entry of ignore) {
        if (
            typeof entry !== "string" ||
            entry.startsWith("/") ||
            entry.split("/").includes("..")
        )
            throw new ToolError(
                `${file} has an invalid ignore entry: ${JSON.stringify(entry)}.`,
            );

        globToRegExp(entry);
    }

    if (schema === 1)
        return {
            schemaVersion: MANIFEST_SCHEMA_VERSION,
            version: data.version,
            tag: String(data.tag ?? ""),
            commit: String(data.commit ?? ""),
            ignore,
            files: {},
            updatedAt: String(data.updatedAt ?? ""),
            legacy: true,
        };

    /** @type {Record<string, FileRecord>} */
    const files = {};

    for (const [relative, record] of Object.entries(data.files ?? {})) {
        if (
            !isSafeRelative(relative) ||
            !record ||
            !parseSemver(/** @type {any} */ (record).base)
        )
            throw new ToolError(
                `${file} has an invalid entry for ${JSON.stringify(relative)}.`,
            );

        files[relative] = /** @type {any} */ (record).conflict
            ? { base: /** @type {any} */ (record).base, conflict: true }
            : { base: /** @type {any} */ (record).base };
    }

    return {
        schemaVersion: MANIFEST_SCHEMA_VERSION,
        version: data.version,
        tag: String(data.tag ?? ""),
        commit: String(data.commit ?? ""),
        ignore,
        files,
        updatedAt: String(data.updatedAt ?? ""),
        legacy: false,
    };
};

/**
 * Serialise a manifest deterministically (sorted keys, 4-space indent to
 * match Biome's JSON formatting) so diffs stay minimal.
 *
 * @param {Omit<Manifest, "legacy" | "schemaVersion" | "updatedAt">} manifest
 * @returns {string} JSON text with a trailing newline.
 */
export const serialiseManifest = (manifest) => {
    const files = Object.fromEntries(
        Object.keys(manifest.files)
            .sort()
            .map((relative) => [relative, manifest.files[relative]]),
    );

    return `${JSON.stringify(
        {
            schemaVersion: MANIFEST_SCHEMA_VERSION,
            package: PACKAGE_NAME,
            repository: REPOSITORY_URL,
            version: manifest.version,
            tag: manifest.tag,
            commit: manifest.commit,
            sourcePath: UPSTREAM_SOURCE_PATH,
            targetPath: TARGET_PATH,
            include: [...INCLUDE_ROOT_FILES, ...INCLUDE_ROOTS],
            exclude: [...EXCLUDE_DESCRIPTION],
            ignore: [...new Set(manifest.ignore)].sort(),
            files,
            updatedAt: new Date().toISOString(),
        },
        null,
        4,
    )}\n`;
};

/**
 * Write the manifest atomically.
 *
 * @param {string} file - Absolute path.
 * @param {Parameters<typeof serialiseManifest>[0]} manifest - Content.
 * @returns {Promise<void>}
 */
export const writeManifest = (file, manifest) =>
    writeFileAtomic(file, serialiseManifest(manifest));
