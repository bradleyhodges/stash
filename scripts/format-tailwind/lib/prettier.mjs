/**
 * @file The Prettier phase: loads the repository's own Prettier and plugins,
 * validates each Tailwind configuration with a probe, then formats every
 * discovered file with bounded concurrency, caching, conflict detection,
 * and per-file error reporting.
 */

import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { MAX_FILE_BYTES } from "../config.mjs";
import { discoverFiles } from "./files.mjs";
import {
    formatDuration,
    hash,
    isFile,
    isInside,
    messageOf,
    plural,
    relativePosix,
    runPool,
    ToolError,
    withRetry,
} from "./utils.mjs";

/** @typedef {import("./targets.mjs").Target} Target */
/** @typedef {import("./cache.mjs").PrettierCache} PrettierCache */
/** @typedef {import("prettier").Options & Record<string, unknown>} Options */

/**
 * @typedef {object} FormatFailure
 * @property {string} file      Root-relative path.
 * @property {string} message   First line of the error.
 * @property {number} [line]    1-based line, when known.
 * @property {number} [column]  1-based column, when known.
 * @property {string} [frame]   Code frame or stack for verbose output.
 */

/**
 * @typedef {object} TargetResult
 * @property {Target} target
 * @property {number} files       Files discovered.
 * @property {string[]} changed   Root-relative files formatted (or that
 *                                would be, in `--check` mode).
 * @property {number} unchanged   Files already formatted.
 * @property {number} cached      Files skipped thanks to the cache.
 * @property {FormatFailure[]} failed Files Prettier could not format.
 * @property {string[]} conflicts Files edited by someone else mid-run.
 * @property {string[]} skipped   Files skipped (too large, not UTF-8...).
 * @property {string[]} warnings  Discovery and configuration warnings.
 * @property {string | undefined} error Target-level failure, if any.
 * @property {number} durationMs
 * @property {boolean} completed  Whether every file was processed.
 */

/**
 * @typedef {object} PrettierPhaseResult
 * @property {TargetResult[]} results
 * @property {{ files: number, changed: number, unchanged: number, cached: number, failed: number, conflicts: number, skipped: number }} totals
 * @property {string[]} errors    Phase-level errors (plugins failed).
 * @property {string[]} warnings  Phase-level warnings (cache, plugins).
 * @property {number} durationMs
 * @property {boolean} aborted    Interrupted by the user.
 * @property {boolean} bailed     Stopped early because of `--bail`.
 */

/** CSS at-rules whose targets influence Tailwind's design system. */
const CSS_IMPORT = /@(?:import|reference)\s+(?:url\(\s*)?(["'])([^"']+)\1/g;
const CSS_COMMENT = /\/\*[\s\S]*?\*\//g;

/** Prettier option keys that carry a Tailwind stylesheet path. */
const STYLESHEET_OPTIONS = [
    "tailwindStylesheet",
    "tailwindcssCanonicalStylesheet",
];

/**
 * Make error messages readable by expressing absolute paths inside the
 * repository relative to its root.
 *
 * @param {string} message - Message that may contain absolute paths.
 * @param {string} root - Repository root.
 * @returns {string} The message with shortened paths.
 */
export const shortenPaths = (message, root) => {
    const variants = [...new Set([root, root.replaceAll("\\", "/")])];
    let result = message;

    for (const prefix of variants) {
        result = result
            .split(`${prefix}${path.sep}`)
            .join("")
            .split(`${prefix}/`)
            .join("")
            .split(prefix)
            .join(".");
    }

    return result;
};

/**
 * Whether a plugin specifier refers to the class canonicaliser.
 *
 * @param {string} name - Plugin specifier or path.
 * @returns {boolean} `true` for prettier-plugin-tailwindcss-canonical-classes.
 */
const isCanonicaliser = (name) =>
    name.includes("tailwindcss-canonical-classes");

/** A tiny TSX snippet used to prove the plugins load for a target. */
const PROBE_SOURCE =
    'export const Probe = () => <div className="[display:flex] p-4" />;\n';
const PROBE_FILENAME = "__format_tailwind_probe__.tsx";

/** Strict decoder: refuse to round-trip files that are not valid UTF-8. */
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/**
 * Find the nearest `package.json` above a resolved module and describe it.
 *
 * @param {string} file - Absolute path inside a package.
 * @returns {Promise<string>} `name@version`, or the path when unknown.
 */
const describePackage = async (file) => {
    let directory = path.dirname(file);

    while (true) {
        try {
            const manifest = JSON.parse(
                await fs.readFile(path.join(directory, "package.json"), "utf8"),
            );

            if (manifest?.name && manifest?.version)
                return `${manifest.name}@${manifest.version}`;
        } catch {
            // Keep walking upwards.
        }

        const parent = path.dirname(directory);

        if (parent === directory) return file;

        directory = parent;
    }
};

/**
 * Sort object keys recursively so equivalent options serialise identically.
 *
 * @param {string} _key - Unused property key.
 * @param {unknown} value - Property value.
 * @returns {unknown} The value with sorted keys.
 */
const sortedReplacer = (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
              Object.entries(value).sort(([a], [b]) =>
                  a < b ? -1 : a > b ? 1 : 0,
              ),
          )
        : value;

/**
 * Convert a Prettier error into a compact, human-friendly description.
 *
 * @param {string} file - Root-relative file path.
 * @param {unknown} error - The thrown error.
 * @returns {FormatFailure} The failure record.
 */
export const describeFormatError = (file, error) => {
    const raw = messageOf(error);
    const [first = "Unknown error", ...rest] = raw.split("\n");
    const location =
        /** @type {{ loc?: { start?: { line?: number, column?: number } } }} */ (
            error
        )?.loc?.start;

    return {
        file,
        message: first.replace(/\s*\(\d+:\d+\)\s*$/, "").trim(),
        line: location?.line,
        column: location?.column,
        frame:
            rest.join("\n").trim() ||
            (location ? undefined : /** @type {Error} */ (error)?.stack),
    };
};

/**
 * Load Prettier and the configured plugins from the repository itself.
 *
 * Prettier is resolved from the repository root rather than from this
 * script's directory, so a stray `node_modules` next to the script can never
 * shadow the version the workspace declares.
 *
 * @param {object} input
 * @param {string} input.root - Repository root.
 * @param {string} input.configPath - Absolute Prettier config path.
 * @returns {Promise<PrettierEngine>} A ready engine.
 * @throws {ToolError} When Prettier or its config cannot be loaded.
 */
export const createPrettierEngine = async ({ root, configPath }) => {
    const rootRequire = createRequire(path.join(root, "package.json"));
    const configRequire = createRequire(configPath);

    /** @type {typeof import("prettier")} */
    let prettier;

    try {
        const entry = rootRequire.resolve("prettier");
        const loaded = await import(pathToFileURL(entry).href);

        prettier = loaded.default ?? loaded;
    } catch (error) {
        throw new ToolError("Prettier is not installed in this workspace.", {
            hint: "Run `pnpm install` at the repository root.",
            cause: error,
        });
    }

    if (!(await isFile(configPath)))
        throw new ToolError(
            `Prettier config not found at ${relativePosix(root, configPath)}.`,
        );

    const configText = await fs.readFile(configPath, "utf8");

    /** @type {Options} */
    let baseConfig;

    try {
        baseConfig =
            (await prettier.resolveConfig(configPath, {
                config: configPath,
                editorconfig: false,
            })) ?? {};
    } catch (error) {
        throw new ToolError(
            `Prettier could not load ${relativePosix(root, configPath)}.`,
            {
                hint: messageOf(error),
                cause: error,
            },
        );
    }

    /**
     * Resolve a plugin specifier to an absolute path so plugin loading does
     * not depend on the current working directory.
     *
     * @param {unknown} specifier - Plugin entry from the config.
     * @returns {unknown} An absolute path, or the original value.
     */
    const resolvePlugin = (specifier) => {
        if (typeof specifier !== "string" || path.isAbsolute(specifier))
            return specifier;
        if (specifier.startsWith("."))
            return path.resolve(path.dirname(configPath), specifier);

        for (const resolver of [configRequire, rootRequire]) {
            try {
                return resolver.resolve(specifier);
            } catch {
                // Try the next resolver; Prettier reports the final failure.
            }
        }

        return specifier;
    };

    const pluginSpecifiers = Array.isArray(baseConfig.plugins)
        ? baseConfig.plugins
        : [];
    const plugins = pluginSpecifiers.map(resolvePlugin);
    const pluginNames = pluginSpecifiers.map(String);
    const pluginVersions = await Promise.all(
        plugins.map((plugin) =>
            typeof plugin === "string" && path.isAbsolute(plugin)
                ? describePackage(plugin)
                : Promise.resolve(String(plugin)),
        ),
    );

    // The fingerprint invalidates the whole cache when tools change.
    const fingerprint = hash(
        JSON.stringify({
            prettier: prettier.version,
            plugins: pluginVersions,
            config: hash(configText),
        }),
    );

    /** @type {Map<string, Promise<string>>} */
    const stylesheetHashes = new Map();

    /**
     * Resolve a CSS `@import` to a local file worth fingerprinting. Remote
     * URLs and third-party packages are ignored; workspace packages (which
     * pnpm links into node_modules) are followed to their real location.
     *
     * @param {string} specifier - Import specifier.
     * @param {string} directory - Directory of the importing stylesheet.
     * @returns {Promise<string | undefined>} Absolute path, if local.
     */
    const resolveCssImport = async (specifier, directory) => {
        if (
            /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(specifier) ||
            specifier.startsWith("data:")
        )
            return undefined;

        if (specifier.startsWith(".") || specifier.startsWith("/"))
            return path.resolve(directory, specifier);

        for (
            let current = directory;
            isInside(root, current);
            current = path.dirname(current)
        ) {
            const candidate = path.join(
                current,
                "node_modules",
                ...specifier.split("/"),
            );

            try {
                const real = await fs.realpath(candidate);

                if (
                    (await isFile(real)) &&
                    isInside(root, real) &&
                    !real.includes(`${path.sep}node_modules${path.sep}`)
                )
                    return real;
            } catch {
                // Not linked here; keep walking up.
            }

            if (current === root) break;
        }

        return undefined;
    };

    /**
     * Hash a stylesheet and every local stylesheet it imports, so theme
     * edits invalidate cached results for the targets that use them.
     *
     * @param {string} entry - Absolute stylesheet path.
     * @returns {Promise<string>} Combined hash.
     */
    const hashStylesheetGraph = (entry) => {
        const cached = stylesheetHashes.get(entry);

        if (cached) return cached;

        const pending = (async () => {
            /** @type {Map<string, string>} */
            const visited = new Map();
            const queue = [entry];

            // Bounded breadth-first walk of the import graph.
            while (queue.length && visited.size < 64) {
                const file = /** @type {string} */ (queue.shift());

                if (visited.has(file)) continue;

                let text;

                try {
                    text = await fs.readFile(file, "utf8");
                } catch {
                    visited.set(file, "missing");
                    continue;
                }

                visited.set(file, hash(text));

                for (const match of text
                    .replace(CSS_COMMENT, "")
                    .matchAll(CSS_IMPORT)) {
                    const resolved = await resolveCssImport(
                        match[2] ?? "",
                        path.dirname(file),
                    );

                    if (resolved && !visited.has(resolved))
                        queue.push(resolved);
                }
            }

            return hash(
                [...visited]
                    .map(
                        ([file, digest]) =>
                            `${relativePosix(root, file)}=${digest}`,
                    )
                    .sort()
                    .join("\n"),
            );
        })();

        stylesheetHashes.set(entry, pending);

        return pending;
    };

    /** @type {Map<string, string>} */
    const optionHashes = new Map();

    /** @type {Map<string, Promise<Options>>} */
    const configsByLocation = new Map();

    /** @type {WeakMap<Options, Map<string, Promise<{ options: Options, optionsHash: string }>>>} */
    const derivedOptions = new WeakMap();

    // Without `overrides`, a file's options depend only on its directory
    // (which .editorconfig files apply) and extension (which sections
    // match), so resolution can be shared. Prettier's own cache is keyed by
    // full path, which costs ~1ms per file on large, mostly cached runs.
    const shareableConfig = !Array.isArray(baseConfig.overrides);

    /**
     * Resolve Prettier's configuration for a file (memoised when safe).
     *
     * @param {string} file - Absolute file path.
     * @returns {Promise<Options>} Resolved configuration.
     */
    const resolveConfigFor = (file) => {
        // Same resolution as the Prettier CLI: explicit config + .editorconfig.
        const load = () =>
            prettier
                .resolveConfig(file, { config: configPath, editorconfig: true })
                .then((resolved) => resolved ?? {});

        if (!shareableConfig) return load();

        const key = `${path.dirname(file)}\0${path.extname(file).toLowerCase()}`;
        let pending = configsByLocation.get(key);

        if (!pending) {
            pending = load();
            configsByLocation.set(key, pending);

            // Never memoise a failure; the next file should retry.
            pending.catch(() => configsByLocation.delete(key));
        }

        return pending;
    };

    /**
     * Resolve the options Prettier will use for `file` in `target`.
     *
     * @param {string} file - Absolute file path.
     * @param {Target} target - Owning target.
     * @returns {Promise<{ options: Options, optionsHash: string }>}
     */
    const resolveOptions = async (file, target) => {
        const resolved = await resolveConfigFor(file);

        // Reuse the computed options when the same configuration object and
        // stylesheet were seen before (the common case for whole folders).
        let perStylesheet = derivedOptions.get(resolved);

        if (!perStylesheet) {
            perStylesheet = new Map();
            derivedOptions.set(resolved, perStylesheet);
        }

        const fallback = degraded.has(target.id);
        const stylesheetKey = `${target.stylesheet ?? ""}\0${fallback}`;
        let derived = perStylesheet.get(stylesheetKey);

        if (!derived) {
            derived = deriveOptions(resolved, target, fallback);
            perStylesheet.set(stylesheetKey, derived);
        }

        return derived;
    };

    /**
     * Combine a resolved configuration with target-specific overrides and
     * compute its cache hash.
     *
     * @param {Options} resolved - Configuration from Prettier.
     * @param {Target} target - Owning target.
     * @param {boolean} fallback - Use the degraded, theme-less options.
     * @returns {Promise<{ options: Options, optionsHash: string }>}
     */
    const deriveOptions = async (resolved, target, fallback) => {
        /** @type {Options} */
        const options = { ...resolved, plugins };

        if (fallback) {
            // Degraded mode: sort with Tailwind's default theme and drop the
            // canonicaliser, which is only safe with the project's theme.
            options.plugins = plugins.filter(
                (_plugin, index) => !isCanonicaliser(pluginNames[index] ?? ""),
            );

            for (const key of STYLESHEET_OPTIONS) delete options[key];
        } else if (target.stylesheet) {
            // Point the Tailwind plugins at the target's own stylesheet.
            const keys = STYLESHEET_OPTIONS.filter((key) => key in resolved);

            for (const key of keys.length ? keys : ["tailwindStylesheet"])
                options[key] = target.stylesheet;
        }

        const serialised = JSON.stringify(options, sortedReplacer);
        let optionsHash = optionHashes.get(serialised);

        if (!optionsHash) {
            const stylesheets = await Promise.all(
                STYLESHEET_OPTIONS.map((key) => options[key])
                    .filter((value) => typeof value === "string")
                    .map((value) =>
                        hashStylesheetGraph(
                            path.resolve(
                                path.dirname(configPath),
                                /** @type {string} */ (value),
                            ),
                        ),
                    ),
            );

            optionsHash = hash(`${serialised}\n${stylesheets.join(",")}`);
            optionHashes.set(serialised, optionsHash);
        }

        return { options, optionsHash };
    };

    /** @type {Map<string, Promise<string>>} */
    const probes = new Map();

    /** Targets running in degraded mode, mapped to the reason. */
    /** @type {Map<string, string>} */
    const degraded = new Map();

    const hasCanonicaliser = pluginNames.some(isCanonicaliser);

    /**
     * Format the probe snippet with the target's current options. Results
     * are shared between targets whose options are identical.
     *
     * @param {Target} target - Target to probe.
     * @returns {Promise<string>} The formatted probe.
     */
    const runProbe = async (target) => {
        const filepath = path.join(target.directory, PROBE_FILENAME);
        const { options, optionsHash } = await resolveOptions(filepath, target);
        let pending = probes.get(optionsHash);

        if (!pending) {
            pending = prettier.format(PROBE_SOURCE, { ...options, filepath });
            probes.set(optionsHash, pending);
        }

        return pending;
    };

    /**
     * Prove that every plugin and the Tailwind stylesheet load for `target`
     * before any of its files are touched.
     *
     * If the stylesheet cannot be loaded (a broken install, a moved file),
     * the target falls back to Tailwind's default theme with canonicalisation
     * disabled: class order may differ slightly from the themed order, but no
     * class is ever rewritten against the wrong theme. Only if Prettier
     * cannot run even then is the target reported as failed.
     *
     * Also detects the canonicaliser silently disabling itself (it swallows
     * stylesheet errors unless DEBUG is set).
     *
     * @param {Target} target - Target to probe.
     * @returns {Promise<{ canonicalInactive: boolean, degraded?: string }>}
     * @throws {unknown} When Prettier cannot format even in degraded mode.
     */
    const probe = async (target) => {
        try {
            const output = await runProbe(target);

            return {
                canonicalInactive:
                    hasCanonicaliser && output.includes("[display:flex]"),
            };
        } catch (error) {
            const reason = describeFormatError(target.relative, error).message;

            degraded.set(target.id, reason);

            try {
                await runProbe(target);
            } catch {
                // Even the default theme fails: this is not a stylesheet
                // problem, so report the original error.
                degraded.delete(target.id);
                throw error;
            }

            return { canonicalInactive: false, degraded: reason };
        }
    };

    return {
        version: prettier.version,
        fingerprint,
        resolveOptions,
        probe,
        format: (source, options) => prettier.format(source, options),
    };
};

/**
 * @typedef {object} PrettierEngine
 * @property {string} version
 * @property {string} fingerprint
 * @property {(file: string, target: Target) => Promise<{ options: Options, optionsHash: string }>} resolveOptions
 * @property {(target: Target) => Promise<{ canonicalInactive: boolean, degraded?: string }>} probe
 * @property {(source: string, options: Options) => Promise<string>} format
 */

/**
 * @typedef {"changed" | "unchanged" | "cached" | "failed" | "conflict" | "skipped" | "vanished"} Outcome
 */

/**
 * Whether two texts differ only in whitespace. Comparing without allocating
 * stripped copies keeps this cheap even for large files.
 *
 * @param {string} a - First text.
 * @param {string} b - Second text.
 * @returns {boolean} `true` when the non-whitespace characters are equal.
 */
export const differsOnlyInWhitespace = (a, b) => {
    const whitespace = /\s/;
    let i = 0;
    let j = 0;

    while (true) {
        while (i < a.length && whitespace.test(a[i] ?? "")) i++;
        while (j < b.length && whitespace.test(b[j] ?? "")) j++;

        if (i >= a.length || j >= b.length)
            return i >= a.length && j >= b.length;
        if (a[i] !== b[j]) return false;

        i++;
        j++;
    }
};

/**
 * Format a single file.
 *
 * @param {object} input
 * @param {PrettierEngine} input.engine
 * @param {PrettierCache} input.cache
 * @param {string} input.root
 * @param {string} input.file - Absolute path.
 * @param {Target} input.target
 * @param {boolean} input.check - Do not write.
 * @param {boolean} [input.layoutOwnedElsewhere] - `true` when Biome formats
 *        the file afterwards. Biome then owns layout, so a Prettier result
 *        that differs from the source only in whitespace is not written.
 * @returns {Promise<{ outcome: Outcome, failure?: FormatFailure, reason?: string }>}
 */
export const formatFile = async ({
    engine,
    cache,
    root,
    file,
    target,
    check,
    layoutOwnedElsewhere = false,
}) => {
    const key = relativePosix(root, file);

    // 1. Snapshot metadata first; it doubles as the concurrent-edit guard.
    let before;

    try {
        before = await withRetry(() => fs.stat(file));
    } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT")
            return { outcome: "vanished" };

        return {
            outcome: "failed",
            failure: {
                file: key,
                message: `Could not read file: ${messageOf(error)}`,
            },
        };
    }

    if (before.size > MAX_FILE_BYTES)
        return {
            outcome: "skipped",
            reason: `larger than ${Math.round(MAX_FILE_BYTES / 1024)} KiB`,
        };

    // 2. Read and decode strictly; never risk mangling non-UTF-8 files.
    let bytes;

    try {
        bytes = await withRetry(() => fs.readFile(file));
    } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT")
            return { outcome: "vanished" };

        return {
            outcome: "failed",
            failure: {
                file: key,
                message: `Could not read file: ${messageOf(error)}`,
            },
        };
    }

    let source;

    try {
        source = UTF8.decode(bytes);
    } catch {
        return { outcome: "skipped", reason: "not valid UTF-8" };
    }

    // 3. Skip work when the cache proves the file is already formatted. The
    //    cache key includes the pipeline: "final after Prettier and Biome"
    //    and "final after Prettier alone" are different claims.
    const resolved = await engine.resolveOptions(file, target);
    const { options } = resolved;
    const optionsHash = layoutOwnedElsewhere
        ? hash(`${resolved.optionsHash}|biome-owns-layout`)
        : resolved.optionsHash;
    const sourceHash = hash(bytes);

    if (cache.isFresh(key, sourceHash, optionsHash))
        return { outcome: "cached" };

    // 4. Format. Syntax errors are per-file problems, not fatal ones.
    let output;

    try {
        output = await engine.format(source, { ...options, filepath: file });
    } catch (error) {
        cache.forget(key);

        return { outcome: "failed", failure: describeFormatError(key, error) };
    }

    if (output === source) {
        cache.remember(key, sourceHash, optionsHash);

        return { outcome: "unchanged" };
    }

    // 5. Biome runs next and has the final say on layout, and it disagrees
    //    with Prettier on some CSS and JSX line breaking. If Prettier only
    //    moved whitespace (no class reordering, no canonicalisation), its
    //    output would just be rewritten by Biome on every run, so skip it.
    if (layoutOwnedElsewhere && differsOnlyInWhitespace(output, source)) {
        cache.remember(key, sourceHash, optionsHash);

        return { outcome: "unchanged" };
    }

    if (check) {
        cache.forget(key);

        return { outcome: "changed" };
    }

    // 6. Refuse to overwrite a file that changed while it was formatted
    //    (for example, saved in an editor mid-run).
    const latest = await withRetry(() => fs.stat(file)).catch(() => undefined);

    if (
        !latest ||
        latest.mtimeMs !== before.mtimeMs ||
        latest.size !== before.size
    )
        return { outcome: "conflict" };

    // 7. Write in place (preserving permissions and links), retrying the
    //    short-lived locks Windows tooling likes to hold.
    const formatted = Buffer.from(output, "utf8");

    try {
        await withRetry(() => fs.writeFile(file, formatted), { retries: 6 });
    } catch (error) {
        cache.forget(key);

        return {
            outcome: "failed",
            failure: {
                file: key,
                message: `Could not write file: ${messageOf(error)}`,
            },
        };
    }

    cache.remember(key, hash(formatted), optionsHash);

    return { outcome: "changed" };
};

/**
 * Run the Prettier phase across the selected targets.
 *
 * @param {object} input
 * @param {string} input.root
 * @param {PrettierEngine} input.engine
 * @param {PrettierCache} input.cache
 * @param {readonly Target[]} input.targets
 * @param {ReadonlyMap<Target, readonly string[]>} [input.filesByTarget]
 *        Explicit files for each target; skips directory discovery.
 * @param {boolean} input.check
 * @param {number} input.concurrency
 * @param {boolean} input.bail
 * @param {AbortSignal} input.signal
 * @param {import("./reporter.mjs").Reporter} input.reporter
 * @param {boolean} [input.layoutOwnedElsewhere] - See {@link formatFile}.
 * @returns {Promise<PrettierPhaseResult>}
 */
export const runPrettierPhase = async ({
    root,
    engine,
    cache,
    targets,
    filesByTarget,
    check,
    concurrency,
    bail,
    signal,
    reporter,
    layoutOwnedElsewhere = false,
}) => {
    const started = performance.now();

    /** @type {string[]} */
    const warnings = [];

    // 1. Discover files for every target concurrently.
    const discovery = reporter.spinner(
        `Discovering files in ${plural(targets.length, "target")}…`,
    );
    const claimed = new Set();

    const discovered = await Promise.all(
        targets.map(async (target) => {
            if (target.problem)
                return {
                    target,
                    files: [],
                    warnings: [],
                    error: target.problem,
                };

            const explicitFiles = filesByTarget?.get(target);

            if (explicitFiles)
                return {
                    target,
                    files: [...explicitFiles].sort(),
                    warnings: [],
                    error: undefined,
                };

            try {
                const result = await discoverFiles({
                    scopeDirectory: target.scopeDirectory,
                    targetDirectory: target.directory,
                    signal,
                });

                return { target, ...result, error: undefined };
            } catch (error) {
                return {
                    target,
                    files: [],
                    warnings: [],
                    error: `Could not list files: ${messageOf(error)}`,
                };
            }
        }),
    );

    // A file belongs to the first target that claims it, so overlapping
    // targets (e.g. `email` and `email/templates`) never format it twice.
    for (const entry of discovered) {
        entry.files = entry.files.filter((file) => {
            if (claimed.has(file)) return false;

            claimed.add(file);

            return true;
        });
    }

    const totalFiles = discovered.reduce(
        (sum, entry) => sum + entry.files.length,
        0,
    );

    if (signal.aborted) discovery.stop();
    else
        discovery.succeed(
            `Found ${plural(totalFiles, "file")} in ${plural(targets.length, "target")}`,
        );

    // 2. Probe each distinct configuration so plugin and stylesheet failures
    //    surface once, clearly, before any file is touched.
    const preparing = reporter.spinner(
        "Loading Prettier plugins and Tailwind design systems…",
    );
    const prepareStarted = performance.now();

    /** @type {Set<string>} */
    const inactiveCanonical = new Set();

    /** Reason → targets, so identical problems are reported once. */
    /** @type {Map<string, string[]>} */
    const degradedReasons = new Map();

    /** @type {Map<string, string[]>} */
    const failureReasons = new Map();

    /**
     * Group a target under a (root-relative, de-duplicated) reason.
     *
     * @param {Map<string, string[]>} groups - Destination map.
     * @param {string} reason - Raw message.
     * @param {string} id - Target id.
     */
    const group = (groups, reason, id) => {
        const key = shortenPaths(reason, root);

        groups.set(key, [...(groups.get(key) ?? []), id]);
    };

    for (const entry of discovered) {
        if (signal.aborted || entry.error || !entry.files.length) continue;

        try {
            const outcome = await engine.probe(entry.target);

            if (outcome.degraded)
                group(degradedReasons, outcome.degraded, entry.target.id);
            else if (outcome.canonicalInactive)
                inactiveCanonical.add(entry.target.id);
        } catch (error) {
            const failure = describeFormatError(entry.target.relative, error);

            entry.error = "Prettier plugins failed to load (see below)";
            group(failureReasons, failure.message, entry.target.id);
        }
    }

    const probeFailures = [...failureReasons.values()].flat().length;
    const degradedCount = [...degradedReasons.values()].flat().length;
    const prepared = reporter.dim(
        `(${formatDuration(performance.now() - prepareStarted)})`,
    );

    if (signal.aborted) preparing.stop();
    else if (probeFailures)
        preparing.fail(
            `Prettier could not load its plugins for ${plural(probeFailures, "target")} ${prepared}`,
        );
    else if (degradedCount)
        preparing.warn(
            `Prettier ${engine.version} ready, without the Tailwind theme for ${plural(degradedCount, "target")} ${prepared}`,
        );
    else preparing.succeed(`Prettier ${engine.version} ready ${prepared}`);

    /** @type {string[]} */
    const errors = [];

    for (const [reason, ids] of failureReasons)
        errors.push(
            `Prettier could not load its plugins for ${ids.join(", ")}: ${reason}. ` +
                "Run `pnpm install` at the repository root and try again.",
        );

    for (const [reason, ids] of degradedReasons)
        warnings.push(
            `The Tailwind stylesheet could not be loaded for ${plural(ids.length, "target")} ` +
                `(${reason}). Their classes were sorted with Tailwind's default theme and ` +
                "canonicalisation was switched off. Run `pnpm install`, or check the stylesheet " +
                `paths in scripts/format-tailwind.${reporter.verbose ? ` Affected: ${ids.join(", ")}.` : ""}`,
        );

    if (inactiveCanonical.size)
        warnings.push(
            `Tailwind class canonicalisation is inactive for ${plural(inactiveCanonical.size, "target")}: ` +
                "prettier-plugin-tailwindcss-canonical-classes could not load the configured stylesheet. " +
                "Class sorting is unaffected. Re-run with DEBUG=1 for the plugin's reason." +
                (reporter.verbose
                    ? ` Affected: ${[...inactiveCanonical].join(", ")}.`
                    : ""),
        );

    // 3. Format, one target at a time, with a single overall progress bar.
    const runnable = discovered.filter(
        (entry) => !entry.error && entry.files.length,
    );
    const progress = reporter.progress({
        total: runnable.reduce((sum, entry) => sum + entry.files.length, 0),
        label: check ? "Checking" : "Formatting",
    });

    /** @type {TargetResult[]} */
    const results = [];
    let failedAny = false;
    let bailed = false;

    for (const entry of discovered) {
        /** @type {TargetResult} */
        const result = {
            target: entry.target,
            files: entry.files.length,
            changed: [],
            unchanged: 0,
            cached: 0,
            failed: [],
            conflicts: [],
            skipped: [],
            warnings: [...entry.warnings],
            error: entry.error,
            durationMs: 0,
            completed: false,
        };

        results.push(result);

        if (result.error) {
            failedAny = true;
            bailed ||= bail;
            progress.log(reporter.targetLine(result, check));
            continue;
        }

        // Show targets that never started, so an interrupted or bailed run
        // is explicit about what was not formatted.
        if (signal.aborted || bailed) {
            progress.log(reporter.targetLine(result, check));
            continue;
        }

        const targetStarted = performance.now();
        let processed = 0;

        progress.setTarget(entry.target.id);

        await runPool(
            entry.files,
            { concurrency, signal, shouldStop: () => bail && failedAny },
            async (file) => {
                const { outcome, failure, reason } = await formatFile({
                    engine,
                    cache,
                    root,
                    file,
                    target: entry.target,
                    check,
                    layoutOwnedElsewhere,
                });
                const key = relativePosix(root, file);

                // Tally the outcome against the target.
                if (outcome === "changed") result.changed.push(key);
                else if (outcome === "unchanged") result.unchanged++;
                else if (outcome === "cached") result.cached++;
                else if (outcome === "conflict") result.conflicts.push(key);
                else if (outcome === "skipped")
                    result.skipped.push(`${key} (${reason})`);
                else if (outcome === "failed" && failure) {
                    result.failed.push(failure);
                    failedAny = true;
                }

                processed++;
                progress.tick({ changed: outcome === "changed" });
            },
        );

        result.durationMs = performance.now() - targetStarted;
        result.completed = processed === entry.files.length;
        result.changed.sort();

        // Forget entries for files that no longer exist, but only when the
        // listing was complete; a partial walk would prune live entries.
        if (!filesByTarget && result.completed && !entry.warnings.length)
            cache.prune(
                entry.target.relative,
                new Set(entry.files.map((file) => relativePosix(root, file))),
            );

        // Persist after every target so an interrupt loses little work.
        const cacheWarning = await cache.save();

        if (cacheWarning && !warnings.includes(cacheWarning))
            warnings.push(cacheWarning);

        progress.log(reporter.targetLine(result, check));

        if (bail && failedAny) bailed = true;
    }

    progress.stop();

    const totals = results.reduce(
        (sum, result) => ({
            files: sum.files + result.files,
            changed: sum.changed + result.changed.length,
            unchanged: sum.unchanged + result.unchanged,
            cached: sum.cached + result.cached,
            failed: sum.failed + result.failed.length,
            conflicts: sum.conflicts + result.conflicts.length,
            skipped: sum.skipped + result.skipped.length,
        }),
        {
            files: 0,
            changed: 0,
            unchanged: 0,
            cached: 0,
            failed: 0,
            conflicts: 0,
            skipped: 0,
        },
    );

    return {
        results,
        totals,
        errors,
        warnings,
        durationMs: performance.now() - started,
        aborted: signal.aborted,
        bailed,
    };
};
