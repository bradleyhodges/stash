/**
 * @file Normalises source text into the repository's house style so that
 * three-way merges only ever see *semantic* differences.
 *
 * Upstream Kumo is formatted with 2-space indentation and its own class
 * ordering; the local copy is formatted by `pnpm format` (Prettier with the
 * Tailwind plugins, then `biome check --write --unsafe`). Merging the raw
 * texts therefore conflicts on almost every line. Running the base, the new
 * upstream and the local file through the *same* pipeline removes that noise.
 *
 * Every stage degrades gracefully: if Prettier or Biome cannot be loaded the
 * remaining stages still run, and a file a formatter cannot parse passes
 * through unchanged. Results are cached by content and toolchain
 * fingerprint, so repeated runs (e.g. while resolving conflicts) are cheap.
 */

import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
    BIOME_CONFIG_NAMES,
    MAX_FILE_BYTES,
    NORMALISABLE_EXTENSIONS,
    PRETTIER_CONFIG_PATH,
    TIMEOUTS,
} from "./config.mjs";
import {
    messageOf,
    readTextIfExists,
    resolveInside,
    runProcess,
    sha512,
    writeFileAtomic,
} from "./utils.mjs";

/**
 * @typedef {object} Normaliser
 * @property {(relative: string, text: string) => Promise<string>} normalise
 *           Format LF text as if it lived at `<target>/<relative>`.
 * @property {() => Promise<void>} flush  Persist the cache.
 * @property {string[]} stages            Active stages, for reporting.
 * @property {string[]} warnings          Degradation notices.
 * @property {{ hits: number, misses: number }} stats
 */

/** Cache file format version; bump to discard old entries. */
const CACHE_VERSION = 2;

/** Entries unused for this long are pruned. */
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** CSS `@import` / `@reference` with a relative specifier. */
const CSS_IMPORT =
    /@(?:import|reference)\s+(?:url\(\s*)?(["'])(\.{1,2}\/[^"']+)\1/g;

/**
 * Describe the nearest package above a resolved module as `name@version`.
 *
 * @param {string} file - Absolute path inside a package.
 * @returns {Promise<string>} Identifier used in the fingerprint.
 */
const describePackage = async (file) => {
    for (
        let directory = path.dirname(file);
        ;
        directory = path.dirname(directory)
    ) {
        try {
            const manifest = JSON.parse(
                (await readTextIfExists(
                    path.join(directory, "package.json"),
                )) ?? "null",
            );

            if (manifest?.name && manifest?.version)
                return `${manifest.name}@${manifest.version}`;
        } catch {
            // Keep walking up.
        }

        if (path.dirname(directory) === directory) return file;
    }
};

/**
 * Hash a stylesheet and its relative imports (bounded), so Tailwind theme
 * changes, which alter class ordering, invalidate the cache.
 *
 * @param {string} entry - Absolute stylesheet path.
 * @returns {Promise<string>} Digest.
 */
const hashStylesheetGraph = async (entry) => {
    /** @type {Map<string, string>} */
    const seen = new Map();
    const queue = [entry];

    while (queue.length && seen.size < 64) {
        const file = /** @type {string} */ (queue.shift());

        if (seen.has(file)) continue;

        const text = await readTextIfExists(file).catch(() => null);

        seen.set(file, text === null ? "missing" : sha512(text));

        for (const match of (text ?? "")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .matchAll(CSS_IMPORT))
            queue.push(path.resolve(path.dirname(file), match[2] ?? ""));
    }

    return sha512(
        [...seen]
            .map(([file, digest]) => `${file}=${digest}`)
            .sort()
            .join("\n"),
    );
};

/**
 * Load the workspace's Prettier with the shared configuration.
 *
 * @param {string} root - Repository root.
 * @returns {Promise<{ format: (text: string, filepath: string) => Promise<string>, probe: () => Promise<string>, id: string }>}
 */
const loadPrettier = async (root) => {
    const rootRequire = createRequire(path.join(root, "package.json"));
    const configPath = path.join(root, ...PRETTIER_CONFIG_PATH.split("/"));
    const configText = await readTextIfExists(configPath);

    if (configText === null)
        throw new Error(`${PRETTIER_CONFIG_PATH} not found`);

    const entry = rootRequire.resolve("prettier");
    const loaded = await import(pathToFileURL(entry).href);
    /** @type {typeof import("prettier")} */
    const prettier = loaded.default ?? loaded;
    const configRequire = createRequire(configPath);
    const base =
        (await prettier.resolveConfig(configPath, {
            config: configPath,
            editorconfig: false,
        })) ?? {};

    /** @param {unknown} specifier */
    const resolvePlugin = (specifier) => {
        if (typeof specifier !== "string" || path.isAbsolute(specifier))
            return specifier;
        if (specifier.startsWith("."))
            return path.resolve(path.dirname(configPath), specifier);

        for (const resolver of [configRequire, rootRequire]) {
            try {
                return resolver.resolve(specifier);
            } catch {
                // Try the next resolver.
            }
        }

        return specifier;
    };

    const plugins = (Array.isArray(base.plugins) ? base.plugins : []).map(
        resolvePlugin,
    );
    const pluginIds = await Promise.all(
        plugins.map((plugin) =>
            typeof plugin === "string" && path.isAbsolute(plugin)
                ? describePackage(plugin)
                : String(plugin),
        ),
    );
    const stylesheets = await Promise.all(
        ["tailwindStylesheet", "tailwindcssCanonicalStylesheet"]
            .map((key) => /** @type {Record<string, unknown>} */ (base)[key])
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

    /** @type {Map<string, Promise<import("prettier").Options>>} */
    const optionsByDirectory = new Map();

    /** @param {string} filepath */
    const optionsFor = (filepath) => {
        const key = `${path.dirname(filepath)}\0${path.extname(filepath)}`;
        let pending = optionsByDirectory.get(key);

        if (!pending) {
            pending = prettier
                .resolveConfig(filepath, {
                    config: configPath,
                    editorconfig: true,
                })
                .then((resolved) => ({ ...(resolved ?? {}), plugins }));
            optionsByDirectory.set(key, pending);
            pending.catch(() => optionsByDirectory.delete(key));
        }

        return pending;
    };

    const format = async (
        /** @type {string} */ text,
        /** @type {string} */ filepath,
    ) => prettier.format(text, { ...(await optionsFor(filepath)), filepath });

    return {
        format,
        // Loading the Tailwind plugins is the expensive part, so the probe
        // runs lazily, the first time a file actually needs formatting.
        probe: () =>
            format(
                'export const Probe = () => <div className="p-4 flex" />;\n',
                path.join(root, "probe.tsx"),
            ),
        id: JSON.stringify({
            prettier: prettier.version,
            plugins: pluginIds,
            config: sha512(configText),
            stylesheets,
        }),
    };
};

/**
 * Detect musl-based Linux without spawning `ldd`.
 *
 * @returns {boolean} `true` on musl libc.
 */
const isMusl = () => {
    if (process.platform !== "linux") return false;

    try {
        const report =
            /** @type {{ header?: { glibcVersionRuntime?: string } }} */ (
                process.report?.getReport()
            );

        return !report?.header?.glibcVersionRuntime;
    } catch {
        return false;
    }
};

/**
 * Locate the workspace's Biome executable and configuration.
 *
 * @param {string} root - Repository root.
 * @returns {Promise<{ command: string, prefix: string[], id: string }>}
 */
const loadBiome = async (root) => {
    const rootRequire = createRequire(path.join(root, "package.json"));
    const manifestPath = rootRequire.resolve("@biomejs/biome/package.json");
    const { version } = JSON.parse(
        (await readTextIfExists(manifestPath)) ?? "{}",
    );
    const biomeRequire = createRequire(manifestPath);
    const configs = await Promise.all(
        BIOME_CONFIG_NAMES.map((name) =>
            readTextIfExists(path.join(root, name)).catch(() => null),
        ),
    );

    /** @type {{ command: string, prefix: string[] }} */
    let binary;

    // biome-ignore lint/suspicious/noUndeclaredEnvVars: The standalone Kumo CLI honours Biome's executable override outside Turbo.
    const biomeBinary = process.env.BIOME_BINARY;

    if (biomeBinary) {
        binary = { command: biomeBinary, prefix: [] };
    } else {
        const platform = `${process.platform}-${process.arch}${isMusl() ? "-musl" : ""}`;
        const executable = process.platform === "win32" ? "biome.exe" : "biome";

        try {
            // The native binary avoids a Node hop and the Windows `.cmd` shim
            // (which would require spawning through a shell).
            binary = {
                command: biomeRequire.resolve(
                    `@biomejs/cli-${platform}/${executable}`,
                ),
                prefix: [],
            };
        } catch {
            binary = {
                command: process.execPath,
                prefix: [path.join(path.dirname(manifestPath), "bin", "biome")],
            };
        }
    }

    const probe = await runProcess(
        binary.command,
        [...binary.prefix, "--version"],
        {
            cwd: root,
            timeoutMs: TIMEOUTS.formatter,
        },
    );

    if (probe.code !== 0)
        throw new Error(
            `biome --version exited ${probe.code}: ${probe.stderr.trim()}`,
        );

    return {
        ...binary,
        id: JSON.stringify({
            biome: version,
            config: configs.map((text) => (text ? sha512(text) : null)),
        }),
    };
};

/**
 * Create a normaliser bound to the repository.
 *
 * @param {object} input
 * @param {string} input.root - Repository root.
 * @param {string} input.targetPath - POSIX target directory relative to root.
 * @param {boolean} input.enabled - When false, only line endings are normalised.
 * @param {string | null} input.cacheFile - Cache path, or `null` to disable.
 * @param {AbortSignal} [input.signal] - Abort signal.
 * @returns {Promise<Normaliser>}
 */
export const createNormaliser = async ({
    root,
    targetPath,
    enabled,
    cacheFile,
    signal,
}) => {
    /** @type {string[]} */
    const warnings = [];
    /** @type {string[]} */
    const stages = [];
    const stats = { hits: 0, misses: 0 };

    if (!enabled) {
        return {
            normalise: async (_relative, text) => text,
            flush: async () => undefined,
            stages,
            warnings,
            stats,
        };
    }

    const [prettierResult, biomeResult] = await Promise.allSettled([
        loadPrettier(root),
        loadBiome(root),
    ]);
    const prettier =
        prettierResult.status === "fulfilled" ? prettierResult.value : null;
    const biome = biomeResult.status === "fulfilled" ? biomeResult.value : null;

    /** @param {unknown} reason */
    const firstLine = (reason) =>
        messageOf(reason)
            .split("\n")
            .map((line) => line.trim())
            .find((line) => /error|cannot|not found|failed/i.test(line)) ??
        messageOf(reason).split("\n")[0];

    if (prettier) stages.push("prettier");
    else
        warnings.push(
            `Prettier unavailable (${firstLine(/** @type {PromiseRejectedResult} */ (prettierResult).reason)}); Tailwind class order is not normalised.`,
        );

    if (biome) stages.push("biome");
    else
        warnings.push(
            `Biome unavailable (${firstLine(/** @type {PromiseRejectedResult} */ (biomeResult).reason)}); imports and lint fixes are not normalised.`,
        );

    const fingerprint = sha512(
        JSON.stringify({
            v: CACHE_VERSION,
            prettier: prettier?.id,
            biome: biome?.id,
        }),
    );
    const now = Date.now();

    /** @type {Map<string, { output: string, used: number }>} */
    let entries = new Map();
    let dirty = false;

    if (cacheFile) {
        try {
            const data = JSON.parse(
                (await readTextIfExists(cacheFile)) ?? "null",
            );

            if (
                data?.fingerprint === fingerprint &&
                data.entries &&
                typeof data.entries === "object"
            )
                entries = new Map(Object.entries(data.entries));
        } catch {
            // A corrupt cache is discarded.
        }
    }

    /** @type {Map<string, Promise<string>>} */
    const inflight = new Map();
    let prettierUsable = Boolean(prettier);
    /** @type {Promise<void> | null} */
    let ready = null;

    /** @returns {Promise<void>} Resolves once the Prettier plugins are proven. */
    const ensureReady = () =>
        (ready ??= (async () => {
            if (!prettier) return;

            try {
                await prettier.probe();
            } catch (error) {
                prettierUsable = false;
                stages.splice(stages.indexOf("prettier"), 1);
                warnings.push(
                    `Prettier plugins failed to load (${messageOf(error).split("\n")[0]}); Tailwind class order is not normalised.`,
                );
            }
        })());

    /**
     * Run the pipeline without caching.
     *
     * @param {string} relative - Path relative to the target.
     * @param {string} text - LF text.
     * @returns {Promise<string>} Normalised LF text.
     */
    const compute = async (relative, text) => {
        const absolute = resolveInside(
            path.join(root, ...targetPath.split("/")),
            relative,
        );
        let current = text;

        await ensureReady();

        if (prettier && prettierUsable) {
            try {
                current = await prettier.format(current, absolute);
            } catch {
                // Unparseable input (or a plugin hiccup): leave it to Biome.
            }
        }

        if (biome) {
            const result = await runProcess(
                biome.command,
                [
                    ...biome.prefix,
                    "check",
                    "--write",
                    "--unsafe",
                    "--colors=off",
                    `--stdin-file-path=${targetPath}/${relative}`,
                ],
                {
                    cwd: root,
                    input: current,
                    timeoutMs: TIMEOUTS.formatter,
                    signal,
                },
            );

            // Biome echoes the input when it cannot parse it; an empty or
            // failed response is ignored rather than trusted.
            if (
                result.code === 0 &&
                !result.timedOut &&
                result.stdout.trim().length > 0
            )
                current = result.stdout;
        }

        return current.replace(/\r\n?/g, "\n");
    };

    return {
        stages,
        warnings,
        stats,
        normalise: async (relative, text) => {
            if (
                !NORMALISABLE_EXTENSIONS.has(
                    path.posix.extname(relative).toLowerCase(),
                ) ||
                text.length > MAX_FILE_BYTES
            )
                return text;

            const key = sha512(`${relative}\0${text}`);
            const cached = entries.get(key);

            if (cached) {
                stats.hits++;
                cached.used = now;
                return cached.output;
            }

            let pending = inflight.get(key);

            if (!pending) {
                stats.misses++;
                pending = compute(relative, text).then((output) => {
                    entries.set(key, { output, used: now });
                    dirty = true;
                    return output;
                });
                inflight.set(key, pending);
                pending
                    .finally(() => inflight.delete(key))
                    .catch(() => undefined);
            }

            return pending;
        },
        flush: async () => {
            // Output produced without a stage the fingerprint promised must
            // never be cached under that fingerprint.
            if (!cacheFile || !dirty || (prettier && !prettierUsable)) return;

            const fresh = [...entries].filter(
                ([, entry]) => now - entry.used < CACHE_TTL_MS,
            );

            await writeFileAtomic(
                cacheFile,
                JSON.stringify({
                    fingerprint,
                    entries: Object.fromEntries(fresh),
                }),
            ).catch(() => undefined);
        },
    };
};
