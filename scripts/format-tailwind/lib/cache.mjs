/**
 * @file A content-addressed cache of files Prettier has already formatted.
 *
 * Each entry records the hash of a file's formatted contents together with
 * the hash of the options it was formatted with. A file is skipped only when
 * both still match, so edits, option changes, stylesheet changes, and tool
 * upgrades all invalidate it automatically. The cache is an optimisation:
 * any problem reading or writing it degrades to "format everything".
 */

import fs from "node:fs/promises";

import { messageOf, writeFileAtomic } from "./utils.mjs";

/** Bump when the on-disk layout changes. */
const SCHEMA_VERSION = 1;

/**
 * @typedef {object} PrettierCache
 * @property {(file: string, contentHash: string, optionsHash: string) => boolean} isFresh
 *           Whether `file` is known to be formatted with these options.
 * @property {(file: string, contentHash: string, optionsHash: string) => void} remember
 *           Record that `file` is formatted with these options.
 * @property {(file: string) => void} forget Remove an entry.
 * @property {(prefix: string, seen: ReadonlySet<string>) => number} prune
 *           Drop entries under `prefix/` that were not `seen`; returns count.
 * @property {() => Promise<string | undefined>} save
 *           Persist if dirty; resolves to a warning message on failure.
 * @property {number} size Number of entries.
 * @property {string | undefined} notice Why the previous cache was discarded.
 */

/**
 * Create a cache that never remembers anything (used by `--no-cache`).
 *
 * @returns {PrettierCache} A no-op cache.
 */
export const createDisabledCache = () => ({
    isFresh: () => false,
    remember: () => undefined,
    forget: () => undefined,
    prune: () => 0,
    save: async () => undefined,
    size: 0,
    notice: undefined,
});

/**
 * Load (or initialise) the cache file.
 *
 * @param {object} input
 * @param {string} input.file - Absolute cache file path.
 * @param {string} input.fingerprint - Hash of tool versions; a mismatch
 *        discards every entry.
 * @returns {Promise<PrettierCache>} The cache.
 */
export const loadCache = async ({ file, fingerprint }) => {
    /** @type {Map<string, string>} */
    let entries = new Map();

    /** @type {string | undefined} */
    let notice;

    try {
        const raw = JSON.parse(await fs.readFile(file, "utf8"));

        if (
            raw?.schema === SCHEMA_VERSION &&
            raw.fingerprint === fingerprint &&
            raw.entries &&
            typeof raw.entries === "object"
        ) {
            entries = new Map(
                Object.entries(raw.entries).filter(
                    ([, value]) => typeof value === "string",
                ),
            );
        } else {
            notice =
                "Tooling or configuration changed; re-checking every file.";
        }
    } catch (error) {
        const code = /** @type {NodeJS.ErrnoException} */ (error).code;

        // A missing cache is the normal first run; anything else (corrupt
        // JSON, permissions) is reported but never fatal.
        if (code !== "ENOENT")
            notice = `Ignoring unreadable cache (${messageOf(error)}).`;
    }

    let dirty = false;

    /**
     * Compose the stored value for an entry.
     *
     * @param {string} contentHash - Hash of formatted contents.
     * @param {string} optionsHash - Hash of formatting options.
     * @returns {string} Stored value.
     */
    const entryValue = (contentHash, optionsHash) =>
        `${contentHash}:${optionsHash}`;

    return {
        isFresh: (key, contentHash, optionsHash) =>
            entries.get(key) === entryValue(contentHash, optionsHash),

        remember: (key, contentHash, optionsHash) => {
            const value = entryValue(contentHash, optionsHash);

            if (entries.get(key) === value) return;

            entries.set(key, value);
            dirty = true;
        },

        forget: (key) => {
            if (entries.delete(key)) dirty = true;
        },

        prune: (prefix, seen) => {
            const scope = prefix === "." ? "" : `${prefix}/`;
            let removed = 0;

            for (const key of entries.keys()) {
                if (!key.startsWith(scope) || seen.has(key)) continue;

                entries.delete(key);
                removed++;
            }

            if (removed) dirty = true;

            return removed;
        },

        save: async () => {
            if (!dirty) return undefined;

            try {
                // Sorted keys keep the file diff-friendly and deterministic.
                const sorted = Object.fromEntries(
                    [...entries].sort(([a], [b]) =>
                        a < b ? -1 : a > b ? 1 : 0,
                    ),
                );

                await writeFileAtomic(
                    file,
                    `${JSON.stringify({ schema: SCHEMA_VERSION, fingerprint, entries: sorted })}\n`,
                );
                dirty = false;

                return undefined;
            } catch (error) {
                return `Could not save the Prettier cache: ${messageOf(error)}`;
            }
        },

        get size() {
            return entries.size;
        },

        notice,
    };
};
