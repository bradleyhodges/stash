/**
 * @file Discovers the files to format inside a target, honouring
 * `.gitignore`/`.prettierignore` files with real gitignore semantics.
 *
 * Unlike a glob, the walker prunes ignored directories before descending,
 * never follows symbolic links (pnpm's `node_modules` is full of them), and
 * reports unreadable directories instead of crashing.
 */

import fs from "node:fs/promises";
import path from "node:path";

import ignore from "ignore";

import { DEFAULT_IGNORES, EXTENSIONS, IGNORE_FILES } from "../config.mjs";
import {
    createLimiter,
    isInside,
    messageOf,
    toPosix,
    withRetry,
} from "./utils.mjs";

/**
 * @typedef {object} IgnoreLayer
 * @property {string} base  Directory the patterns are relative to.
 * @property {import("ignore").Ignore} matcher Compiled patterns.
 */

/**
 * @typedef {object} DiscoveryResult
 * @property {string[]} files     Absolute file paths, sorted.
 * @property {string[]} warnings  Non-fatal problems (unreadable folders).
 */

const EXTENSION_SET = new Set(
    EXTENSIONS.map((extension) => extension.toLowerCase()),
);

/** Directory reads in flight at once; plenty for SSDs, gentle on HDDs. */
const READ_CONCURRENCY = 32;

/**
 * Read the ignore files that exist in `directory` into layers.
 *
 * @param {string} directory - Directory to inspect.
 * @param {ReadonlySet<string>} [entries] - Known entry names, when the
 *        directory has already been listed (saves a stat per ignore file).
 * @returns {Promise<IgnoreLayer[]>} Zero or more layers.
 */
const readIgnoreLayers = async (directory, entries) => {
    /** @type {IgnoreLayer[]} */
    const layers = [];

    for (const name of IGNORE_FILES) {
        if (entries && !entries.has(name)) continue;

        try {
            const contents = await withRetry(() =>
                fs.readFile(path.join(directory, name), "utf8"),
            );

            layers.push({ base: directory, matcher: ignore().add(contents) });
        } catch (error) {
            // A missing file (or a directory with that name) is expected;
            // anything else is worth surfacing.
            const code = /** @type {NodeJS.ErrnoException} */ (error).code;

            if (code !== "ENOENT" && code !== "EISDIR" && code !== "ENOTDIR")
                throw error;
        }
    }

    return layers;
};

/**
 * Decide whether a path is ignored by the active layers.
 *
 * Layers are evaluated from the outermost directory inwards, so a deeper
 * ignore file can re-include (`!pattern`) what a shallower one excluded,
 * exactly as Git does.
 *
 * @param {readonly IgnoreLayer[]} layers - Active layers, outermost first.
 * @param {string} absolute - Absolute path to test.
 * @param {boolean} directory - Whether the path is a directory.
 * @returns {boolean} `true` when the path should be skipped.
 */
export const isIgnored = (layers, absolute, directory) => {
    let ignored = false;

    for (const { base, matcher } of layers) {
        if (!isInside(base, absolute) || base === absolute) continue;

        const relative = toPosix(path.relative(base, absolute));
        const verdict = matcher.test(directory ? `${relative}/` : relative);

        if (verdict.ignored) ignored = true;
        else if (verdict.unignored) ignored = false;
    }

    return ignored;
};

/**
 * Build the ignore layers that apply at the root of a target: the built-in
 * defaults plus every ignore file from the scope directory down to the
 * target directory (inclusive).
 *
 * @param {string} scopeDirectory - Absolute scope directory.
 * @param {string} targetDirectory - Absolute target directory.
 * @returns {Promise<IgnoreLayer[]>} Layers, outermost first.
 */
export const buildRootLayers = async (scopeDirectory, targetDirectory) => {
    /** @type {string[]} */
    const chain = [];

    // Walk upwards from the target to the scope, then reverse so the
    // outermost directory is evaluated first.
    let current = targetDirectory;

    while (isInside(scopeDirectory, current)) {
        chain.push(current);

        if (current === scopeDirectory) break;

        current = path.dirname(current);
    }

    chain.reverse();

    const layers = [
        { base: targetDirectory, matcher: ignore().add([...DEFAULT_IGNORES]) },
    ];

    for (const directory of chain)
        layers.push(...(await readIgnoreLayers(directory)));

    return layers;
};

/**
 * Collect every formattable file in a target.
 *
 * @param {object} input
 * @param {string} input.scopeDirectory - Absolute scope directory.
 * @param {string} input.targetDirectory - Absolute target directory.
 * @param {AbortSignal} [input.signal] - Stops the walk when aborted.
 * @returns {Promise<DiscoveryResult>} Files and any warnings.
 */
export const discoverFiles = async ({
    scopeDirectory,
    targetDirectory,
    signal,
}) => {
    const limit = createLimiter(READ_CONCURRENCY);
    const rootLayers = await buildRootLayers(scopeDirectory, targetDirectory);

    /** @type {string[]} */
    const files = [];

    /** @type {string[]} */
    const warnings = [];

    /**
     * Visit one directory, then its children concurrently. The limiter only
     * wraps the read itself, so recursion never holds a slot (no deadlock).
     *
     * @param {string} directory - Absolute directory to visit.
     * @param {readonly IgnoreLayer[]} inherited - Layers from ancestors.
     * @returns {Promise<void>}
     */
    const visit = async (directory, inherited) => {
        if (signal?.aborted) return;

        /** @type {import("node:fs").Dirent[]} */
        let entries;

        try {
            entries = await limit(() =>
                withRetry(
                    () => fs.readdir(directory, { withFileTypes: true }),
                    { signal },
                ),
            );
        } catch (error) {
            if (!signal?.aborted)
                warnings.push(
                    `Could not read ${directory}: ${messageOf(error)}`,
                );

            return;
        }

        // Nested ignore files scope their rules to this subtree.
        let layers = inherited;

        if (directory !== targetDirectory) {
            const names = new Set(entries.map((entry) => entry.name));
            const nested = await readIgnoreLayers(directory, names).catch(
                (error) => {
                    warnings.push(
                        `Could not read ignore file in ${directory}: ${messageOf(error)}`,
                    );
                    return [];
                },
            );

            if (nested.length) layers = [...inherited, ...nested];
        }

        /** @type {string[]} */
        const children = [];

        for (const entry of entries) {
            // Never follow links: they lead to node_modules stores and loops.
            if (entry.isSymbolicLink()) continue;

            const absolute = path.join(directory, entry.name);

            if (entry.isDirectory()) {
                if (!isIgnored(layers, absolute, true)) children.push(absolute);
                continue;
            }

            if (!entry.isFile()) continue;
            if (!EXTENSION_SET.has(path.extname(entry.name).toLowerCase()))
                continue;
            if (isIgnored(layers, absolute, false)) continue;

            files.push(absolute);
        }

        await Promise.all(children.map((child) => visit(child, layers)));
    };

    await visit(targetDirectory, rootLayers);

    // Sort for stable progress output and deterministic cache pruning.
    files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    return { files, warnings };
};
