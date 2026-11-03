/**
 * @file Decides, file by file, how to reconcile the local copy with a new
 * upstream version. Pure with respect to the file system: it reads through
 * the injected `local` adapter and returns a plan; nothing is written here.
 *
 * Decision table for a tracked file (base B → target T):
 *
 * | situation                                   | outcome            |
 * | ------------------------------------------- | ------------------ |
 * | deleted locally                             | stays deleted, ignored |
 * | upstream unchanged (B == T)                 | nothing to do      |
 * | upstream change is formatting-only          | nothing to do      |
 * | local equals base (after normalising)       | fast-forward to T  |
 * | local already equals T                      | nothing to do      |
 * | both changed                                | three-way merge    |
 * | removed upstream, local pristine            | delete             |
 * | removed upstream, local customised          | keep, stop tracking |
 *
 * Untracked upstream files are added only when their component is installed
 * (or `--add` / `--add-new` asks for them); a same-named local file is
 * adopted when identical and merged (add/add) otherwise.
 */

import { COLLECTION_ROOTS } from "./config.mjs";
import { hasConflictMarkers } from "./merge.mjs";
import { createMatcher, encodeText, mapPool } from "./utils.mjs";

/** @typedef {import("./manifest.mjs").FileRecord} FileRecord */
/** @typedef {import("./upstream.mjs").Snapshot} Snapshot */
/** @typedef {import("./utils.mjs").DecodedText} DecodedText */
/** @typedef {import("./cli.mjs").ConflictMode} ConflictMode */

/**
 * @typedef {"unchanged" | "cosmetic" | "updated" | "merged" | "already-applied" | "added" | "adopted"
 *   | "deleted" | "kept-removed" | "deleted-locally" | "ignored" | "conflict"} Status
 */

/**
 * @typedef {object} ConflictDetail
 * @property {"merge" | "add-add"} kind
 * @property {number} hunks          Hunks git reported.
 * @property {number} unresolved     Hunks needing a human.
 * @property {string | null} baseVersion
 * @property {string} base           Normalised base text ("" for add/add).
 * @property {string} upstream       Normalised upstream text.
 * @property {string} merged         Merge with standard markers.
 */

/**
 * @typedef {object} PlanEntry
 * @property {string} path               Relative to the target directory.
 * @property {Status} status
 * @property {string} [detail]           Extra context for reports.
 * @property {string} [write]            Text to write (final encoding).
 * @property {boolean} [remove]          Delete the local file.
 * @property {FileRecord | null} record  Manifest record after the sync
 *                                       (`null` = not tracked).
 * @property {ConflictDetail} [conflict]
 * @property {Record<string, number>} [resolved]  Automatic hunk resolutions.
 */

/**
 * @typedef {object} Plan
 * @property {PlanEntry[]} entries
 * @property {string[]} ignore      Ignore list after the sync.
 * @property {string[]} available   New upstream files not installed.
 * @property {number} ignoredUpstream  Upstream files skipped via `ignore`.
 */

/**
 * @typedef {object} LocalAdapter
 * @property {(relative: string) => Promise<DecodedText | null>} read
 * @property {(relative: string) => Promise<boolean>} hasDirectory
 */

/**
 * The installable unit an upstream path belongs to: a component folder
 * (`components/badge`), a flat root folder (`utils`), or a root file.
 *
 * @param {string} relative - Path relative to the target.
 * @returns {{ path: string, directory: boolean }} Unit.
 */
export const unitOf = (relative) => {
    const segments = relative.split("/");

    if (segments.length === 1) return { path: relative, directory: false };
    if (
        segments.length >= 3 &&
        COLLECTION_ROOTS.has(/** @type {string} */ (segments[0]))
    )
        return { path: `${segments[0]}/${segments[1]}`, directory: true };

    return { path: /** @type {string} */ (segments[0]), directory: true };
};

/**
 * Derive tracked files for a manifest that does not record them (v1, or an
 * explicit `--base`): every base-snapshot file present locally is tracked;
 * the rest were deleted locally and are ignored — as a whole unit when the
 * entire component folder is gone.
 *
 * @param {object} input
 * @param {Snapshot} input.base - Snapshot the local copy derives from.
 * @param {(relative: string) => boolean} input.isIgnored - Existing ignores.
 * @param {LocalAdapter} input.local - Local file access.
 * @returns {Promise<{ files: Record<string, FileRecord>, ignore: string[] }>}
 */
export const deriveTracking = async ({ base, isIgnored, local }) => {
    /** @type {Record<string, FileRecord>} */
    const files = {};
    /** @type {Map<string, { directory: boolean, total: number, missing: string[] }>} */
    const units = new Map();

    for (const relative of base.files.keys()) {
        if (isIgnored(relative)) continue;

        const unit = unitOf(relative);
        const entry = units.get(unit.path) ?? {
            directory: unit.directory,
            total: 0,
            missing: [],
        };

        entry.total++;
        units.set(unit.path, entry);

        if (await local.read(relative))
            files[relative] = { base: base.version };
        else entry.missing.push(relative);
    }

    /** @type {string[]} */
    const ignore = [];

    for (const [unit, entry] of units) {
        if (!entry.missing.length) continue;

        if (
            entry.directory &&
            entry.missing.length === entry.total &&
            !(await local.hasDirectory(unit))
        )
            ignore.push(`${unit}/**`);
        else ignore.push(...entry.missing);
    }

    return { files, ignore };
};

/**
 * Build the reconciliation plan.
 *
 * @param {object} input
 * @param {Record<string, FileRecord>} input.tracked - Tracked files.
 * @param {string[]} input.ignore - Current ignore list.
 * @param {Snapshot} input.target - Snapshot being synced to.
 * @param {Map<string, Snapshot>} input.snapshots - Base snapshots by version.
 * @param {LocalAdapter} input.local - Local file access.
 * @param {(relative: string, text: string) => Promise<string>} input.normalise
 * @param {(input: import("./merge.mjs").MergeInput) => Promise<import("./merge.mjs").MergeResult>} input.merge
 * @param {object} input.options
 * @param {ConflictMode} input.options.conflicts - Conflict mode.
 * @param {string[]} input.options.preferUpstream - Globs.
 * @param {string[]} input.options.preferLocal - Globs.
 * @param {string[]} input.options.add - Globs of files to install.
 * @param {boolean} input.options.addNew - Install all new files.
 * @param {number} input.options.concurrency - Parallel workers.
 * @param {AbortSignal} [input.signal] - Abort signal.
 * @returns {Promise<Plan>}
 */
export const createPlan = async ({
    tracked,
    ignore,
    target,
    snapshots,
    local,
    normalise,
    merge,
    options,
    signal,
}) => {
    const isIgnored = createMatcher(ignore);
    const isRequested = createMatcher(options.add);
    const prefersUpstream = createMatcher(options.preferUpstream);
    const prefersLocal = createMatcher(options.preferLocal);
    /** @type {string[]} */
    const newlyIgnored = [];
    /** @type {string[]} */
    const available = [];
    let ignoredUpstream = 0;

    /**
     * Fallback strategy for genuinely conflicting hunks in a file.
     *
     * @param {string} relative - Path.
     * @returns {"ours" | "theirs" | "union" | null} Strategy.
     */
    const strategyFor = (relative) => {
        if (prefersUpstream(relative)) return "theirs";
        if (prefersLocal(relative)) return "ours";

        return options.conflicts === "ours" ||
            options.conflicts === "theirs" ||
            options.conflicts === "union"
            ? options.conflicts
            : null;
    };

    /**
     * Encode text for writing, preserving the local file's line endings.
     *
     * @param {string} text - LF text.
     * @param {DecodedText | null} existing - Current local file.
     * @returns {string} Text to write.
     */
    const encodeFor = (text, existing) =>
        encodeText(text, existing ?? undefined);

    /**
     * Turn a merge result into a plan entry.
     *
     * @param {object} input
     * @param {string} input.relative
     * @param {DecodedText | null} input.current - Local file.
     * @param {import("./merge.mjs").MergeResult} input.result
     * @param {"merge" | "add-add"} input.kind
     * @param {string | null} input.baseVersion
     * @param {string} input.base - Normalised base.
     * @param {string} input.upstream - Normalised upstream.
     * @param {FileRecord | null} input.previous - Record before the sync.
     * @returns {Promise<PlanEntry>}
     */
    const settle = async ({
        relative,
        current,
        result,
        kind,
        baseVersion,
        base,
        upstream,
        previous,
    }) => {
        const resolved = Object.fromEntries(
            Object.entries(result.resolved).filter(([, count]) => count > 0),
        );

        if (result.unresolved === 0) {
            const text = await normalise(relative, result.text);

            if (current && text === current.text)
                return {
                    path: relative,
                    status: "already-applied",
                    record: { base: target.version },
                    resolved,
                };

            return {
                path: relative,
                status: "merged",
                write: encodeFor(text, current),
                record: { base: target.version },
                resolved,
                detail:
                    kind === "add-add"
                        ? "merged with a same-named local file"
                        : undefined,
            };
        }

        const conflict = {
            kind,
            hunks: result.hunks,
            unresolved: result.unresolved,
            baseVersion,
            base,
            upstream,
            merged: result.text,
        };

        if (options.conflicts === "markers")
            return {
                path: relative,
                status: "conflict",
                write: encodeFor(result.text, current),
                record: { base: target.version, conflict: true },
                conflict,
                resolved,
            };

        // `keep` and `abort`: leave the file alone and keep the old base so
        // the upstream change is offered again on the next run.
        return {
            path: relative,
            status: "conflict",
            record: previous,
            conflict,
            resolved,
        };
    };

    /**
     * Reconcile one tracked file.
     *
     * @param {string} relative - Path.
     * @param {FileRecord} record - Current record.
     * @returns {Promise<PlanEntry>}
     */
    const planTracked = async (relative, record) => {
        const current = await local.read(relative);

        if (!current) {
            newlyIgnored.push(relative);
            return { path: relative, status: "deleted-locally", record: null };
        }

        if (isIgnored(relative))
            return { path: relative, status: "ignored", record: null };

        if (hasConflictMarkers(current.text))
            throw Object.assign(
                new Error(`${relative} contains unresolved conflict markers.`),
                { code: "KUMO_MARKERS" },
            );

        const baseText = snapshots.get(record.base)?.files.get(relative);
        const upstreamText = target.files.get(relative);

        // The recorded base no longer has this file (e.g. a hand-edited
        // manifest): reconcile it like a same-named local file.
        if (baseText === undefined)
            return planUntracked(relative, current, record);

        if (upstreamText === undefined) {
            if (
                current.text === baseText ||
                (await normalise(relative, current.text)) ===
                    (await normalise(relative, baseText))
            )
                return {
                    path: relative,
                    status: "deleted",
                    remove: true,
                    record: null,
                    detail: "removed upstream",
                };

            return {
                path: relative,
                status: "kept-removed",
                record: null,
                detail: "removed upstream; your customised copy was kept",
            };
        }

        if (baseText === upstreamText)
            return {
                path: relative,
                status: "unchanged",
                record: { base: target.version },
            };

        const [base, upstream, ours] = await Promise.all([
            normalise(relative, baseText),
            normalise(relative, upstreamText),
            normalise(relative, current.text),
        ]);

        if (base === upstream)
            return {
                path: relative,
                status: "cosmetic",
                record: { base: target.version },
            };
        if (ours === upstream || current.text === upstream)
            return {
                path: relative,
                status: "already-applied",
                record: { base: target.version },
            };
        if (ours === base)
            return {
                path: relative,
                status: "updated",
                write: encodeFor(upstream, current),
                record: { base: target.version },
            };

        const result = await merge({
            ours,
            base,
            theirs: upstream,
            labels: {
                ours: `local ${relative}`,
                base: `kumo@${record.base}`,
                theirs: `kumo@${target.version}`,
            },
            strategy: strategyFor(relative),
        });

        return settle({
            relative,
            current,
            result,
            kind: "merge",
            baseVersion: record.base,
            base,
            upstream,
            previous: record,
        });
    };

    /**
     * Reconcile an upstream file that is not tracked yet.
     *
     * @param {string} relative - Path.
     * @param {DecodedText | null} current - Local file, if any.
     * @param {FileRecord | null} previous - Record before the sync.
     * @returns {Promise<PlanEntry>}
     */
    const planUntracked = async (relative, current, previous) => {
        const upstreamText = /** @type {string} */ (target.files.get(relative));
        const upstream = await normalise(relative, upstreamText);

        if (!current)
            return {
                path: relative,
                status: "added",
                write: encodeFor(upstream, null),
                record: { base: target.version },
            };

        if (hasConflictMarkers(current.text))
            throw Object.assign(
                new Error(`${relative} contains unresolved conflict markers.`),
                { code: "KUMO_MARKERS" },
            );

        const ours = await normalise(relative, current.text);

        if (ours === upstream || current.text === upstreamText)
            return {
                path: relative,
                status: "adopted",
                record: { base: target.version },
            };

        const result = await merge({
            ours,
            base: "",
            theirs: upstream,
            labels: {
                ours: `local ${relative}`,
                base: "(no common base)",
                theirs: `kumo@${target.version}`,
            },
            strategy: strategyFor(relative),
        });

        return settle({
            relative,
            current,
            result,
            kind: "add-add",
            baseVersion: null,
            base: "",
            upstream,
            previous,
        });
    };

    /** @type {(() => Promise<PlanEntry | null>)[]} */
    const tasks = [];

    for (const [relative, record] of Object.entries(tracked))
        tasks.push(() => planTracked(relative, record));

    for (const relative of target.files.keys()) {
        if (Object.hasOwn(tracked, relative)) continue;

        const requested = isRequested(relative);

        if (isIgnored(relative) && !requested) {
            ignoredUpstream++;
            continue;
        }

        tasks.push(async () => {
            const current = await local.read(relative);

            if (!current) {
                const unit = unitOf(relative);
                const installed =
                    unit.directory && (await local.hasDirectory(unit.path));

                if (!(options.addNew || requested || installed)) {
                    available.push(relative);
                    return null;
                }
            }

            return planUntracked(relative, current, null);
        });
    }

    const entries = /** @type {PlanEntry[]} */ (
        (
            await mapPool(tasks, options.concurrency, (task) => task(), signal)
        ).filter(Boolean)
    );

    entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

    // Ignore list: keep existing entries unless something they match is now
    // tracked (the user re-installed it with --add), then add new deletions.
    const trackedAfter = entries
        .filter((entry) => entry.record)
        .map((entry) => entry.path);
    const keptIgnores = ignore.filter((pattern) => {
        const matches = createMatcher([pattern]);

        return !trackedAfter.some((relative) => matches(relative));
    });

    // A component folder deleted wholesale is recorded as one glob, so files
    // upstream adds to it later are not offered either.
    /** @type {Set<string>} */
    const compressed = new Set();

    for (const relative of newlyIgnored) {
        const unit = unitOf(relative);

        compressed.add(
            unit.directory && !(await local.hasDirectory(unit.path))
                ? `${unit.path}/**`
                : relative,
        );
    }

    return {
        entries,
        ignore: [...new Set([...keptIgnores, ...compressed])].sort(),
        available: available.sort(),
        ignoredUpstream,
    };
};
