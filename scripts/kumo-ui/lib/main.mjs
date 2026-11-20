/**
 * @file Orchestrates a Kumo sync: resolve → fetch → normalise → plan →
 * apply → report. See ../README.md for the behaviour in detail.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
    acquireLock,
    applyTransaction,
    assertCleanTarget,
    writeWorkspace,
} from "./apply.mjs";
import { parseArguments, renderHelp } from "./cli.mjs";
import {
    CACHE_PATH,
    EXIT,
    MANIFEST_NAME,
    MAX_FILE_BYTES,
    PACKAGE_NAME,
    TARGET_PATH,
    WORKSPACE_NAME,
} from "./config.mjs";
import { readManifest, serialiseManifest } from "./manifest.mjs";
import { createMergeEngine, hasConflictMarkers } from "./merge.mjs";
import { createNormaliser } from "./normalise.mjs";
import { createPlan, deriveTracking } from "./plan.mjs";
import { buildReport, createReporter, printSummary } from "./report.mjs";
import { createWorkRoot, loadSnapshot, resolveVersion } from "./upstream.mjs";
import {
    compareSemver,
    createMatcher,
    decodeText,
    InterruptError,
    messageOf,
    plural,
    readTextIfExists,
    removePath,
    resolveInside,
    ToolError,
    UsageError,
    writeFileAtomic,
} from "./utils.mjs";

/** Repository root: three levels above this file (scripts/kumo-ui/lib). */
const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "..",
);

/**
 * Run the sync.
 *
 * @param {readonly string[]} argv - Command-line arguments.
 * @returns {Promise<number>} Exit code.
 */
export const main = async (argv) => {
    /** @type {import("./cli.mjs").Options} */
    let options;

    try {
        options = parseArguments(argv);
    } catch (error) {
        createReporter({ verbose: false, quiet: false }).error(
            messageOf(error),
            /** @type {UsageError} */ (error).hint,
        );
        return EXIT.usage;
    }

    if (options.help) {
        process.stdout.write(renderHelp());
        return EXIT.ok;
    }

    const reporter = createReporter(options);
    const targetRoot = path.join(ROOT, ...TARGET_PATH.split("/"));
    const manifestFile = path.join(targetRoot, MANIFEST_NAME);
    const cacheDirectory = path.join(ROOT, ...CACHE_PATH.split("/"));
    const controller = new AbortController();
    const onSignal = (/** @type {NodeJS.Signals} */ signal) => {
        if (controller.signal.aborted) return;
        reporter.warn(
            `Received ${signal}; stopping safely (changes in progress are rolled back)…`,
        );
        controller.abort(new InterruptError(signal));
    };
    const { signal } = controller;

    process.on("SIGINT", onSignal);
    process.on("SIGTERM", onSignal);

    /** @type {(() => Promise<void>) | null} */
    let release = null;
    /** @type {string | null} */
    let workRoot = null;

    try {
        const elapsed = reporter.timer("total");

        /** @type {import("./plan.mjs").LocalAdapter} */
        const local = {
            read: async (relative) => {
                const raw = await readTextIfExists(
                    resolveInside(targetRoot, relative),
                    MAX_FILE_BYTES,
                );

                return raw === null ? null : decodeText(raw);
            },
            hasDirectory: async (relative) => {
                try {
                    return (
                        await fs.stat(resolveInside(targetRoot, relative))
                    ).isDirectory();
                } catch {
                    return false;
                }
            },
        };

        // ── Preflight ────────────────────────────────────────────────────
        if (!(await readTextIfExists(path.join(ROOT, "package.json"))))
            throw new ToolError(
                `Could not locate the repository root (expected ${ROOT}).`,
            );

        const manifest = await readManifest(manifestFile);
        const pendingConflicts = Object.entries(manifest?.files ?? {}).filter(
            ([, record]) => record.conflict,
        );
        /** @type {string[]} */
        const unresolved = [];

        for (const [relative] of pendingConflicts) {
            const current = await local.read(relative);

            if (current && hasConflictMarkers(current.text))
                unresolved.push(relative);
        }

        if (unresolved.length)
            throw new UsageError(
                `${plural(unresolved.length, "file")} from the last sync still contain conflict markers:\n${unresolved
                    .map((file) => `    ${file}`)
                    .join("\n")}`,
                {
                    hint: `Resolve them (review copies: ${TARGET_PATH}/${WORKSPACE_NAME}/), then run the sync again.`,
                },
            );

        if (!manifest && !options.base) {
            const existing = (
                await fs.readdir(targetRoot).catch(() => [])
            ).filter((name) => name !== WORKSPACE_NAME);

            if (existing.length)
                throw new UsageError(
                    `${TARGET_PATH} has files but no ${MANIFEST_NAME}.`,
                    {
                        hint: "Pass --base <version> with the Kumo version those files came from to adopt them.",
                    },
                );
        }

        // ── Resolve versions ─────────────────────────────────────────────
        const resolved = await resolveVersion({
            requested: options.version,
            offline: options.offline,
            warn: reporter.warn,
            signal,
        });
        const targetVersion = resolved.version;
        const currentVersion = manifest?.version ?? null;

        reporter.info(
            `\nKumo sync · ${options.base ?? currentVersion ?? "empty"} → ${targetVersion}`,
        );
        reporter.step(
            `Resolved ${PACKAGE_NAME}@${targetVersion} (${resolved.via})`,
        );

        if (
            currentVersion &&
            compareSemver(targetVersion, currentVersion) < 0 &&
            !options.allowDowngrade
        )
            throw new UsageError(
                `${targetVersion} is older than the synced ${currentVersion}.`,
                {
                    hint: "Pass --allow-downgrade if that is intentional.",
                },
            );

        const upToDate =
            manifest &&
            !manifest.legacy &&
            !options.base &&
            !options.force &&
            !options.addNew &&
            options.add.length === 0 &&
            pendingConflicts.length === 0 &&
            manifest.version === targetVersion &&
            Object.values(manifest.files).every(
                (record) => record.base === targetVersion,
            );

        if (upToDate) {
            reporter.info(
                `\n${PACKAGE_NAME} is already synced at ${targetVersion}. Use --force to reconcile again.\n`,
            );
            return EXIT.ok;
        }

        if (!options.dryRun) {
            if (!options.allowDirty)
                await assertCleanTarget({
                    root: ROOT,
                    targetPath: TARGET_PATH,
                    warn: reporter.warn,
                });
            release = await acquireLock(cacheDirectory);
        }

        workRoot = await createWorkRoot();

        // ── Fetch snapshots ──────────────────────────────────────────────
        const derivedBase =
            options.base ?? (manifest?.legacy ? manifest.version : null);
        const versions = new Set([targetVersion]);

        if (derivedBase) versions.add(derivedBase);
        if (manifest && !manifest.legacy)
            for (const record of Object.values(manifest.files))
                versions.add(record.base);

        const fetchTimer = reporter.timer("fetch");
        const loaded = await Promise.all(
            [...versions].map((version) =>
                loadSnapshot({
                    version,
                    cacheDirectory,
                    workRoot: /** @type {string} */ (workRoot),
                    useCache: options.cache,
                    offline: options.offline,
                    signal,
                }),
            ),
        );
        const snapshots = new Map(
            loaded.map((snapshot) => [snapshot.version, snapshot]),
        );
        const target = /** @type {import("./upstream.mjs").Snapshot} */ (
            snapshots.get(targetVersion)
        );

        reporter.step(
            `Loaded upstream ${loaded.map((snapshot) => `${snapshot.version} (${snapshot.source})`).join(", ")} in ${fetchTimer()}`,
        );

        // ── Establish what is tracked ────────────────────────────────────
        /** @type {Record<string, import("./manifest.mjs").FileRecord>} */
        let tracked = {};
        /** @type {string[]} */
        let ignore = manifest?.ignore ?? [];
        let addNew = options.addNew;

        if (!manifest && !options.base) {
            addNew = true; // First sync into an empty target installs everything.
        } else if (derivedBase && (!manifest || manifest.legacy)) {
            const derived = await deriveTracking({
                base: /** @type {import("./upstream.mjs").Snapshot} */ (
                    snapshots.get(derivedBase)
                ),
                isIgnored: createMatcher(ignore),
                local,
            });

            tracked = derived.files;
            ignore = [...new Set([...ignore, ...derived.ignore])];
            reporter.step(
                `Derived tracking from ${derivedBase}: ${plural(Object.keys(tracked).length, "installed file")}, ${plural(
                    derived.ignore.length,
                    "deleted path",
                )} recorded as ignored`,
            );
        } else if (manifest) {
            tracked = { ...manifest.files };

            if (options.base) {
                const base = /** @type {import("./upstream.mjs").Snapshot} */ (
                    snapshots.get(options.base)
                );

                for (const relative of Object.keys(tracked))
                    if (base.files.has(relative))
                        tracked[relative] = { base: options.base };
            }
        }

        // ── Normalise, merge, plan ───────────────────────────────────────
        const normaliser = await createNormaliser({
            root: ROOT,
            targetPath: TARGET_PATH,
            enabled: options.normalise,
            cacheFile: options.cache
                ? path.join(cacheDirectory, "normalise-cache.json")
                : null,
            signal,
        });

        const merger = await createMergeEngine({ workRoot, signal });
        const planTimer = reporter.timer("plan");
        const plan = await createPlan({
            tracked,
            ignore,
            target,
            snapshots,
            local,
            normalise: normaliser.normalise,
            merge: merger.merge,
            options: { ...options, addNew },
            signal,
        }).catch((error) => {
            if (error?.code === "KUMO_MARKERS")
                throw new UsageError(messageOf(error), {
                    hint: "Resolve the markers before syncing again.",
                });
            throw error;
        });

        // Warnings may only surface once a file is formatted (lazy probe).
        for (const warning of normaliser.warnings) reporter.warn(warning);

        if (
            options.normalise &&
            normaliser.stats.misses > 0 &&
            normaliser.stages.length === 0
        )
            throw new ToolError(
                "Neither Prettier nor Biome could run, so upstream cannot be normalised to house style.",
                {
                    hint: "Run `pnpm install` at the repository root, or pass --no-normalize to merge raw text (expect far more conflicts).",
                },
            );

        await normaliser.flush();

        reporter.step(
            `Planned ${plural(plan.entries.length, "file")} in ${planTimer()} (normaliser: ${
                normaliser.stages.join(" + ") || "off"
            }, ${normaliser.stats.hits} cached / ${normaliser.stats.misses} formatted; merge: ${
                merger.capabilities.zdiff3 ? "zdiff3" : "diff3"
            }${merger.capabilities.histogram ? " + histogram" : ""})`,
        );

        printSummary({
            plan,
            reporter,
            verbose: options.verbose,
            mode: options.conflicts,
            dryRun: options.dryRun,
        });

        const conflicts = plan.entries.filter(
            (entry) => entry.status === "conflict",
        );
        const resolvedSince = pendingConflicts.filter(([relative]) =>
            plan.entries.some(
                (entry) =>
                    entry.path === relative && entry.status !== "conflict",
            ),
        ).length;

        if (resolvedSince)
            reporter.step(
                `${plural(resolvedSince, "previously conflicted file")} confirmed resolved`,
            );

        const writeReport = async (/** @type {boolean} */ applied) => {
            if (!options.report) return;

            const destination = path.resolve(process.cwd(), options.report);

            await writeFileAtomic(
                destination,
                `${JSON.stringify(buildReport({ from: currentVersion, to: targetVersion, plan, applied, mode: options.conflicts }), null, 4)}\n`,
            );
            reporter.detail(`Report written to ${destination}`);
        };

        if (options.dryRun) {
            await writeReport(false);
            reporter.info(
                `Dry run complete in ${elapsed()}; nothing was written.`,
            );
            return conflicts.length ? EXIT.conflicts : EXIT.ok;
        }

        if (options.conflicts === "abort" && conflicts.length) {
            const workspace = await writeWorkspace({
                targetRoot,
                version: targetVersion,
                conflicts,
                mode: "abort",
            });

            await writeReport(false);
            reporter.error(
                `Stopped: ${plural(conflicts.length, "file")} need manual resolution, so nothing was written.`,
                `Review copies: ${path.relative(ROOT, workspace)}. Re-run with --conflicts markers to merge in place.`,
            );
            return EXIT.conflicts;
        }

        // ── Apply ────────────────────────────────────────────────────────
        /** @type {Record<string, import("./manifest.mjs").FileRecord>} */
        const files = {};

        for (const entry of plan.entries)
            if (entry.record) files[entry.path] = entry.record;

        /** @type {import("./apply.mjs").Change[]} */
        const changes = plan.entries
            .filter((entry) => entry.write !== undefined || entry.remove)
            .map((entry) => ({
                path: entry.path,
                content: entry.remove
                    ? null
                    : /** @type {string} */ (entry.write),
            }));

        // The manifest goes last: if anything before it fails, the old
        // manifest (and every file) is restored together.
        changes.push({
            path: MANIFEST_NAME,
            content: serialiseManifest({
                version: targetVersion,
                tag: target.tag,
                commit: target.commit,
                ignore: plan.ignore,
                files,
            }),
        });

        const { backup } = await applyTransaction({
            directory: targetRoot,
            changes,
            backupRoot: path.join(cacheDirectory, "backups"),
            signal,
        });
        const workspace = await writeWorkspace({
            targetRoot,
            version: targetVersion,
            conflicts,
            mode: options.conflicts,
        });

        await writeReport(true);
        reporter.detail(`Backup of the previous state: ${backup}`);

        const written = changes.length - 1;

        if (conflicts.length) {
            const hunks = conflicts.reduce(
                (sum, entry) => sum + (entry.conflict?.unresolved ?? 0),
                0,
            );

            reporter.info(
                options.conflicts === "markers"
                    ? `Synced ${targetVersion} in ${elapsed()} with ${plural(hunks, "conflicting hunk")} in ${plural(
                          conflicts.length,
                          "file",
                      )}.\n  1. Resolve the <<<<<<< markers (search the folder for "<<<<<<<").\n  2. Run \`pnpm bump-kumo-ui\` again to confirm everything is resolved.\n  Review copies (.base / .upstream / .merged): ${path.relative(ROOT, workspace)}\n  Undo everything: git checkout -- ${TARGET_PATH}`
                    : `Synced ${targetVersion} in ${elapsed()}; ${plural(conflicts.length, "conflicted file")} left untouched and will be retried next run.\n  Review copies: ${path.relative(ROOT, workspace)}`,
            );
            return EXIT.conflicts;
        }

        reporter.info(
            `Synced ${PACKAGE_NAME} ${targetVersion} in ${elapsed()} (${plural(written, "file")} changed, manifest updated).\n  Review: git diff -- ${TARGET_PATH}`,
        );
        return EXIT.ok;
    } catch (error) {
        if (error instanceof InterruptError || signal.aborted) {
            reporter.error("Interrupted. No partial changes were left behind.");
            return EXIT.interrupted;
        }

        if (error instanceof UsageError) {
            reporter.error(error.message, error.hint);
            return EXIT.usage;
        }

        if (error instanceof ToolError) {
            reporter.error(
                error.message,
                error.hint,
                options.verbose
                    ? error.details
                    : error.details?.split("\n").slice(-6).join("\n"),
            );
            return EXIT.failure;
        }

        reporter.error(
            `Unexpected failure: ${messageOf(error)}`,
            "Re-run with --verbose; please report this with the stack trace below.",
            error instanceof Error ? error.stack : undefined,
        );
        return EXIT.failure;
    } finally {
        process.off("SIGINT", onSignal);
        process.off("SIGTERM", onSignal);

        await release?.();

        if (workRoot) {
            if (options.keepTemp)
                reporter.info(`Kept temporary files at ${workRoot}`);
            else await removePath(workRoot).catch(() => undefined);
        }
    }
};
