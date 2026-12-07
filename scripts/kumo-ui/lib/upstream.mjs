/**
 * @file Upstream access: resolve which version to sync (npm registry with a
 * git fallback) and materialise immutable source snapshots per version
 * (sparse, blob-filtered git clones, cached on disk so repeat runs are
 * instant and work offline).
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
    EXCLUDE_DESCRIPTION,
    EXCLUDED_DIRECTORY_NAMES,
    EXCLUDED_FILE_NAMES,
    EXCLUDED_FILE_PATTERNS,
    INCLUDE_ROOT_FILES,
    INCLUDE_ROOTS,
    MAX_FILE_BYTES,
    PACKAGE_NAME,
    REPOSITORY_URL,
    RETRIES,
    SNAPSHOT_SCHEMA_VERSION,
    TIMEOUTS,
    tagFor,
    UPSTREAM_SOURCE_PATH,
} from "./config.mjs";
import {
    compareSemver,
    decodeText,
    messageOf,
    parseSemver,
    readTextIfExists,
    removePath,
    runProcess,
    sha512,
    ToolError,
    toPosix,
    UsageError,
    withRetry,
    writeFileAtomic,
} from "./utils.mjs";

/**
 * @typedef {object} Snapshot
 * @property {string} version            Exact package version.
 * @property {string} tag                Git tag the snapshot was taken from.
 * @property {string} commit             Commit the tag pointed at.
 * @property {Map<string, string>} files POSIX path → LF-normalised text.
 * @property {"cache" | "git"} source    Where the snapshot came from.
 */

const FILTERS = JSON.stringify({
    source: UPSTREAM_SOURCE_PATH,
    roots: INCLUDE_ROOTS,
    files: INCLUDE_ROOT_FILES,
    exclude: EXCLUDE_DESCRIPTION,
    patterns: EXCLUDED_FILE_PATTERNS.map(String),
});

/** Fingerprint of the include/exclude rules; changes invalidate caches. */
const FILTER_FINGERPRINT = sha512(FILTERS);

const DEFAULT_NPM_REGISTRY = "https://registry.npmjs.org/";

/** Environment that keeps git non-interactive and locale-stable. */
const GIT_ENV = Object.freeze({
    GIT_TERMINAL_PROMPT: "0",
    GCM_INTERACTIVE: "never",
    GIT_ASKPASS: "",
    SSH_ASKPASS: "",
    LC_ALL: "C",
    LANG: "C",
});

/**
 * Configuration applied to every git invocation: never convert line
 * endings (a global `core.autocrlf=true` on Windows would otherwise turn
 * every upstream line into a spurious change), allow long paths, and use
 * protocol v2 for efficient partial clones.
 */
const GIT_CONFIG = Object.freeze([
    "-c",
    "core.autocrlf=false",
    "-c",
    "core.eol=lf",
    "-c",
    "core.longpaths=true",
    "-c",
    "core.symlinks=false",
    "-c",
    "advice.detachedHead=false",
    "-c",
    "protocol.version=2",
]);

/**
 * Verifies legacy cache entries so upgrades remain available offline.
 *
 * @param {string} text - Serialized cache entry or filter settings.
 *
 * @returns {string} The original SHA-256 digest in lowercase hex.
 */
const legacyDigest = (text) => createHash("sha256").update(text).digest("hex");

/**
 * Run git and throw a descriptive {@link ToolError} on failure.
 *
 * @param {readonly string[]} args - Arguments after the global config.
 * @param {{ cwd?: string, timeoutMs?: number, signal?: AbortSignal }} [options]
 * @returns {Promise<string>} Standard output.
 */
export const git = async (
    args,
    { cwd, timeoutMs = TIMEOUTS.gitLocal, signal } = {},
) => {
    /** @type {import("./utils.mjs").ProcessResult} */
    let result;

    try {
        result = await runProcess("git", [...GIT_CONFIG, ...args], {
            cwd,
            timeoutMs,
            signal,
            env: GIT_ENV,
        });
    } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error)?.code === "ENOENT")
            throw new ToolError("git is not installed or not on PATH.", {
                hint: "Install Git (https://git-scm.com) and re-open your terminal.",
                cause: error,
            });
        throw error;
    }

    if (result.timedOut)
        throw new ToolError(
            `git ${args[0]} timed out after ${Math.round(timeoutMs / 1000)}s.`,
            {
                details: result.stderr.trim(),
            },
        );

    if (result.code !== 0)
        throw new ToolError(`git ${args[0]} failed (exit ${result.code}).`, {
            details: (result.stderr || result.stdout).trim(),
        });

    return result.stdout;
};

/**
 * Whether a git failure looks permanent (missing tag, bad URL, auth) rather
 * than a transient network problem worth retrying.
 *
 * @param {unknown} error - Thrown value.
 * @returns {boolean} `true` when retrying could help.
 */
const isRetryableGitError = (error) => {
    if (!(error instanceof ToolError)) return false;

    const details = `${error.message}\n${error.details ?? ""}`.toLowerCase();

    return !/not found|could not find remote branch|repository .* not found|authentication failed|invalid refspec|unknown option/.test(
        details,
    );
};

/**
 * Decide whether a registry response warrants a retry.
 *
 * @param {unknown} error - Thrown value.
 * @returns {boolean} `true` for network errors, timeouts, 429 and 5xx.
 */
const isRetryableHttpError = (error) => {
    const status = /** @type {{ status?: number }} */ (error)?.status;

    if (typeof status === "number") return status === 429 || status >= 500;

    return !(error instanceof UsageError);
};

/**
 * Fetch package metadata from the configured npm registry (honours
 * `npm_config_registry`, which pnpm and npm export to scripts).
 *
 * @param {AbortSignal} [signal] - Abort signal.
 * @returns {Promise<{ distTags: Record<string, string>, versions: string[] }>}
 */
const fetchRegistryMetadata = async (signal) => {
    // biome-ignore lint/suspicious/noUndeclaredEnvVars: npm and pnpm pass the registry to this standalone CLI outside Turbo.
    const registryOverride = process.env.npm_config_registry;

    const registry = (registryOverride || DEFAULT_NPM_REGISTRY).replace(
        /\/+$/,
        "",
    );
    const url = `${registry}/${PACKAGE_NAME.replace("/", "%2f")}`;

    return withRetry(
        async () => {
            const response = await fetch(url, {
                headers: {
                    // The abbreviated document is a fraction of the full one.
                    accept: "application/vnd.npm.install-v1+json; q=1.0, application/json; q=0.8",
                    "user-agent": "stash-bump-kumo-ui",
                },
                redirect: "follow",
                signal: signal
                    ? AbortSignal.any([
                          signal,
                          AbortSignal.timeout(TIMEOUTS.registry),
                      ])
                    : AbortSignal.timeout(TIMEOUTS.registry),
            });

            if (!response.ok)
                throw Object.assign(
                    new ToolError(
                        `Registry responded ${response.status} for ${url}.`,
                    ),
                    { status: response.status },
                );

            const body =
                /** @type {{ "dist-tags"?: Record<string, string>, versions?: Record<string, unknown> }} */ (
                    await response.json()
                );

            return {
                distTags: body?.["dist-tags"] ?? {},
                versions: Object.keys(body?.versions ?? {}),
            };
        },
        {
            retries: RETRIES.registry,
            baseDelayMs: 400,
            shouldRetry: isRetryableHttpError,
            signal,
        },
    );
};

/**
 * List released versions from the upstream repository's tags.
 *
 * @param {AbortSignal} [signal] - Abort signal.
 * @returns {Promise<string[]>} Versions, ascending.
 */
export const listTaggedVersions = async (signal) => {
    const output = await withRetry(
        () =>
            git(
                [
                    "ls-remote",
                    "--tags",
                    "--refs",
                    REPOSITORY_URL,
                    `refs/tags/${tagFor("*")}`,
                ],
                {
                    timeoutMs: TIMEOUTS.gitNetwork,
                    signal,
                },
            ),
        {
            retries: RETRIES.gitNetwork,
            baseDelayMs: 1000,
            shouldRetry: isRetryableGitError,
            signal,
        },
    );
    const prefix = `refs/tags/${tagFor("")}`;

    return output
        .split("\n")
        .map((line) => line.split("\t")[1]?.trim() ?? "")
        .filter((ref) => ref.startsWith(prefix))
        .map((ref) => ref.slice(prefix.length))
        .filter((version) => parseSemver(version))
        .sort(compareSemver);
};

/**
 * Resolve a requested version or dist-tag to an exact version.
 *
 * @param {object} input
 * @param {string | null} input.requested - Version, dist-tag, or `null` for latest.
 * @param {boolean} input.offline - Forbid network access.
 * @param {(message: string) => void} input.warn - Warning sink.
 * @param {AbortSignal} [input.signal] - Abort signal.
 * @returns {Promise<{ version: string, via: string }>}
 */
export const resolveVersion = async ({ requested, offline, warn, signal }) => {
    const wanted = requested ?? "latest";

    if (parseSemver(wanted)) return { version: wanted, via: "argument" };

    if (offline)
        throw new UsageError(`Cannot resolve "${wanted}" offline.`, {
            hint: "Pass an exact version with --version when using --offline.",
        });

    try {
        const { distTags } = await fetchRegistryMetadata(signal);
        const version = distTags[wanted];

        if (!version || !parseSemver(version))
            throw new UsageError(
                `${PACKAGE_NAME} has no dist-tag "${wanted}".`,
                {
                    hint: `Known tags: ${Object.keys(distTags).join(", ") || "none"}.`,
                },
            );

        return { version, via: `npm dist-tag "${wanted}"` };
    } catch (error) {
        if (
            error instanceof UsageError ||
            signal?.aborted ||
            wanted !== "latest"
        )
            throw error;

        // The registry is unreachable (proxy, outage); fall back to git tags.
        warn(
            `npm registry unavailable (${messageOf(error)}); using the newest stable git tag.`,
        );

        const stable = (await listTaggedVersions(signal)).filter(
            (version) => !parseSemver(version)?.prerelease.length,
        );
        const version = stable.at(-1);

        if (!version)
            throw new ToolError(`No release tags found in ${REPOSITORY_URL}.`, {
                cause: error,
            });

        return { version, via: "git tags" };
    }
};

/**
 * Whether an upstream path is mirrored.
 *
 * @param {string} relative - POSIX path relative to the upstream source root.
 * @returns {boolean} `true` when the file belongs in the snapshot.
 */
export const isMirrored = (relative) => {
    const segments = relative.split("/");
    const name = segments.at(-1) ?? "";

    if (
        segments
            .slice(0, -1)
            .some((segment) => EXCLUDED_DIRECTORY_NAMES.has(segment))
    )
        return false;
    if (EXCLUDED_FILE_NAMES.has(name)) return false;
    if (EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(name)))
        return false;
    if (segments.length === 1) return INCLUDE_ROOT_FILES.includes(name);

    return INCLUDE_ROOTS.includes(/** @type {string} */ (segments[0]));
};

/**
 * Recursively collect regular files below a directory (symlinks skipped).
 *
 * @param {string} directory - Absolute directory.
 * @returns {Promise<string[]>} Absolute file paths.
 */
const walk = async (directory) => {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(
        entries.map(async (entry) => {
            const full = path.join(directory, entry.name);

            if (entry.isDirectory()) return walk(full);

            return entry.isFile() ? [full] : [];
        }),
    );

    return nested.flat();
};

/**
 * Clone one tag sparsely and read the mirrored files.
 *
 * @param {string} version - Exact version.
 * @param {string} workRoot - Directory for temporary clones.
 * @param {AbortSignal} [signal] - Abort signal.
 * @returns {Promise<{ commit: string, files: Map<string, string> }>}
 */
const cloneSnapshot = async (version, workRoot, signal) => {
    const tag = tagFor(version);
    const clone = path.join(
        workRoot,
        `kumo-${version.replace(/[^0-9A-Za-z.-]/g, "_")}`,
    );

    await withRetry(
        async (attempt) => {
            if (attempt > 0) await removePath(clone);

            await git(
                [
                    "clone",
                    "--quiet",
                    "--depth=1",
                    "--single-branch",
                    "--no-tags",
                    "--filter=blob:none",
                    "--no-checkout",
                    "--config",
                    "core.autocrlf=false",
                    "--config",
                    "core.eol=lf",
                    "--config",
                    "core.longpaths=true",
                    "--branch",
                    tag,
                    "--",
                    REPOSITORY_URL,
                    clone,
                ],
                { timeoutMs: TIMEOUTS.gitNetwork, signal },
            );
            await git(
                ["-C", clone, "sparse-checkout", "set", UPSTREAM_SOURCE_PATH],
                {
                    signal,
                },
            );
            // Checkout downloads the needed blobs in one batched request.
            await git(["-C", clone, "checkout", "--quiet", "HEAD"], {
                timeoutMs: TIMEOUTS.gitNetwork,
                signal,
            });
        },
        {
            retries: RETRIES.gitNetwork,
            baseDelayMs: 1500,
            shouldRetry: isRetryableGitError,
            signal,
        },
    ).catch((error) => {
        if (
            error instanceof ToolError &&
            /not found|could not find remote branch/i.test(error.details ?? "")
        )
            throw new UsageError(`Upstream tag ${tag} does not exist.`, {
                hint: "Check the version with `pnpm view @cloudflare/kumo versions`.",
            });
        throw error;
    });

    const commit = (
        await git(["-C", clone, "rev-parse", "HEAD"], { signal })
    ).trim();
    const sourceRoot = path.join(clone, ...UPSTREAM_SOURCE_PATH.split("/"));
    let absolute;

    try {
        absolute = await walk(sourceRoot);
    } catch (error) {
        throw new ToolError(`${UPSTREAM_SOURCE_PATH} is missing from ${tag}.`, {
            hint: "Upstream may have moved its source; update UPSTREAM_SOURCE_PATH in lib/config.mjs.",
            cause: error,
        });
    }

    /** @type {Map<string, string>} */
    const files = new Map();

    for (const file of absolute.sort()) {
        const relative = toPosix(path.relative(sourceRoot, file));

        if (!isMirrored(relative)) continue;

        let raw;

        try {
            raw = await readTextIfExists(file, MAX_FILE_BYTES);
        } catch {
            // Binary assets and oversized files are not source; skip them.
            continue;
        }

        // Text that decodes but contains NUL bytes is binary in disguise.
        if (raw !== null && !raw.includes("\0"))
            files.set(relative, decodeText(raw).text);
    }

    if (files.size === 0)
        throw new ToolError(`No mirrored files were found in ${tag}.`, {
            hint: "Check INCLUDE_ROOTS in lib/config.mjs against the upstream layout.",
        });

    return { commit, files };
};

/**
 * Path of the cached snapshot for a version.
 *
 * @param {string} cacheDirectory - Cache root.
 * @param {string} version - Exact version.
 * @returns {string} Absolute path.
 */
const snapshotPath = (cacheDirectory, version) =>
    path.join(
        cacheDirectory,
        "snapshots",
        `${version.replace(/[^0-9A-Za-z.+-]/g, "_")}.json`,
    );

/**
 * Load a snapshot from the cache, validating its shape and integrity.
 *
 * @param {string} file - Cache file.
 * @param {string} version - Expected version.
 * @returns {Promise<Snapshot | null>} The snapshot, or `null` when unusable.
 */
const readCachedSnapshot = async (file, version) => {
    try {
        const raw = await readTextIfExists(file);

        if (raw === null) return null;

        const data = JSON.parse(raw);
        const legacy = data?.schema === 1;
        const filters = legacy
            ? legacyDigest(FILTERS).slice(0, 16)
            : FILTER_FINGERPRINT;

        if (
            (!legacy && data?.schema !== SNAPSHOT_SCHEMA_VERSION) ||
            data.filters !== filters ||
            data.version !== version ||
            typeof data.commit !== "string" ||
            !data.files ||
            typeof data.files !== "object"
        )
            return null;

        const files = new Map(
            Object.entries(/** @type {Record<string, string>} */ (data.files)),
        );

        const serialized = JSON.stringify([...files]);
        const checksum = legacy ? legacyDigest(serialized) : sha512(serialized);
        if (checksum !== data.integrity) return null;

        // A verified snapshot can move to SHA-512 without fetching source again.
        if (legacy)
            await writeFileAtomic(
                file,
                JSON.stringify({
                    ...data,
                    schema: SNAPSHOT_SCHEMA_VERSION,
                    filters: FILTER_FINGERPRINT,
                    integrity: sha512(serialized),
                }),
            ).catch(() => undefined);

        return {
            version,
            tag: tagFor(version),
            commit: data.commit,
            files,
            source: "cache",
        };
    } catch {
        // A corrupt cache entry is simply refetched.
        return null;
    }
};

/**
 * Obtain the snapshot for a version, from the cache when possible.
 *
 * @param {object} input
 * @param {string} input.version - Exact version.
 * @param {string} input.cacheDirectory - Cache root.
 * @param {string} input.workRoot - Directory for temporary clones.
 * @param {boolean} input.useCache - Read/write the snapshot cache.
 * @param {boolean} input.offline - Forbid network access.
 * @param {AbortSignal} [input.signal] - Abort signal.
 * @returns {Promise<Snapshot>}
 */
export const loadSnapshot = async ({
    version,
    cacheDirectory,
    workRoot,
    useCache,
    offline,
    signal,
}) => {
    const file = snapshotPath(cacheDirectory, version);

    if (useCache) {
        const cached = await readCachedSnapshot(file, version);

        if (cached) return cached;
    }

    if (offline)
        throw new UsageError(`No cached snapshot for ${tagFor(version)}.`, {
            hint: "Run once without --offline to populate the cache.",
        });

    const { commit, files } = await cloneSnapshot(version, workRoot, signal);

    if (useCache) {
        const entries = [...files];

        await writeFileAtomic(
            file,
            JSON.stringify({
                schema: SNAPSHOT_SCHEMA_VERSION,
                filters: FILTER_FINGERPRINT,
                version,
                commit,
                fetchedAt: new Date().toISOString(),
                integrity: sha512(JSON.stringify(entries)),
                files: Object.fromEntries(entries),
            }),
        ).catch(() => undefined); // A cache write failure must not fail the sync.
    }

    return { version, tag: tagFor(version), commit, files, source: "git" };
};

/**
 * Create a unique temporary directory for clones and merge scratch files.
 *
 * @returns {Promise<string>} Absolute path.
 */
export const createWorkRoot = () =>
    fs.mkdtemp(path.join(os.tmpdir(), "kumo-sync-"));
