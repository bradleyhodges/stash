/**
 * @file Side effects: repository safety checks, a cross-process lock, a
 * transactional apply with backup and rollback, and the conflict review
 * workspace.
 */

import fs from "node:fs/promises";
import path from "node:path";

import { BACKUPS_TO_KEEP, TIMEOUTS, WORKSPACE_NAME } from "./config.mjs";
import {
    messageOf,
    plural,
    readTextIfExists,
    removePath,
    resolveInside,
    runProcess,
    ToolError,
    UsageError,
    withRetry,
    writeFileAtomic,
} from "./utils.mjs";

/**
 * Refuse to run over uncommitted changes in the target: git is the undo
 * button for a sync, and mixing hand edits into it makes review impossible.
 * The review workspace is generated output and is ignored.
 *
 * @param {object} input
 * @param {string} input.root - Repository root.
 * @param {string} input.targetPath - POSIX target relative to root.
 * @param {(message: string) => void} input.warn - Warning sink.
 * @returns {Promise<void>}
 * @throws {UsageError} When the target has uncommitted changes.
 */
export const assertCleanTarget = async ({ root, targetPath, warn }) => {
    let result;

    try {
        result = await runProcess(
            "git",
            [
                "-c",
                "core.quotepath=off",
                "status",
                "--porcelain=v1",
                "--untracked-files=all",
                "--",
                targetPath,
            ],
            { cwd: root, timeoutMs: TIMEOUTS.gitLocal },
        );
    } catch (error) {
        warn(
            `Could not run git status (${messageOf(error)}); continuing without the clean-tree safety net.`,
        );
        return;
    }

    if (result.code !== 0) {
        warn(
            "The target is not inside a git repository; there is no undo beyond the sync's own backup.",
        );
        return;
    }

    const workspace = `${targetPath}/${WORKSPACE_NAME}/`;
    const dirty = result.stdout
        .split("\n")
        .map((line) => line.slice(3).trim().replace(/^"|"$/g, ""))
        .filter(
            (file) =>
                file &&
                !file.startsWith(workspace) &&
                !file.startsWith(`${workspace.slice(0, -1)}`),
        );

    if (dirty.length)
        throw new UsageError(
            `${plural(dirty.length, "uncommitted change")} under ${targetPath}:\n${dirty
                .slice(0, 10)
                .map((file) => `    ${file}`)
                .join(
                    "\n",
                )}${dirty.length > 10 ? `\n    … and ${dirty.length - 10} more` : ""}`,
            {
                hint: "Commit or stash them first so the sync can be reviewed and undone with git, or pass --allow-dirty.",
            },
        );
};

/**
 * Whether a process is still running.
 *
 * @param {number} pid - Process id.
 * @returns {boolean} `true` when alive (or not ours to signal).
 */
const isAlive = (pid) => {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return /** @type {NodeJS.ErrnoException} */ (error).code === "EPERM";
    }
};

/**
 * Take an exclusive lock so two syncs never interleave. A lock left by a
 * crashed process (dead pid, or older than an hour) is broken safely.
 *
 * @param {string} cacheDirectory - Cache root.
 * @returns {Promise<() => Promise<void>>} Release function.
 * @throws {UsageError} When another sync is running.
 */
export const acquireLock = async (cacheDirectory) => {
    const file = path.join(cacheDirectory, "sync.lock");

    await fs.mkdir(cacheDirectory, { recursive: true });

    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            await fs.writeFile(
                file,
                JSON.stringify({ pid: process.pid, at: Date.now() }),
                { flag: "wx" },
            );

            return async () => {
                await fs.rm(file, { force: true }).catch(() => undefined);
            };
        } catch (error) {
            if (/** @type {NodeJS.ErrnoException} */ (error).code !== "EEXIST")
                throw error;

            const holder = JSON.parse(
                (await readTextIfExists(file).catch(() => null)) ?? "{}",
            );
            const stale =
                !Number.isInteger(holder?.pid) ||
                !isAlive(holder.pid) ||
                Date.now() - Number(holder.at ?? 0) > 3_600_000;

            if (!stale)
                throw new UsageError(
                    `Another kumo sync is running (pid ${holder.pid}).`,
                    {
                        hint: `If that is wrong, delete ${file}.`,
                    },
                );

            await fs.rm(file, { force: true });
        }
    }

    throw new UsageError(`Could not acquire ${file}.`);
};

/**
 * @typedef {object} Change
 * @property {string} path            Relative to `directory`.
 * @property {string | null} content  New text, or `null` to delete.
 */

/**
 * Apply changes as a unit. Every affected file is backed up first; if any
 * write fails (or the run is interrupted) all files are restored and files
 * that did not exist are removed again.
 *
 * @param {object} input
 * @param {string} input.directory - Absolute target directory.
 * @param {Change[]} input.changes - Writes and deletions (manifest last).
 * @param {string} input.backupRoot - Absolute directory for backups.
 * @param {AbortSignal} [input.signal] - Abort signal (checked between files).
 * @returns {Promise<{ backup: string }>}
 */
export const applyTransaction = async ({
    directory,
    changes,
    backupRoot,
    signal,
}) => {
    const backup = path.join(
        backupRoot,
        new Date().toISOString().replace(/[:.]/g, "-"),
    );
    /** @type {{ path: string, existed: boolean }[]} */
    const journal = [];

    await fs.mkdir(backup, { recursive: true });

    // 1. Back up everything first, so a failure mid-apply is recoverable.
    for (const change of changes) {
        const absolute = resolveInside(directory, change.path);
        const original = await readTextIfExists(absolute);

        if (original !== null)
            await writeFileAtomic(
                resolveInside(path.join(backup, "files"), change.path),
                original,
            );

        journal.push({ path: change.path, existed: original !== null });
    }

    await writeFileAtomic(
        path.join(backup, "journal.json"),
        `${JSON.stringify({ directory, journal }, null, 4)}\n`,
    );

    /** @type {string[]} */
    const touched = [];

    try {
        // 2. Apply.
        for (const change of changes) {
            if (signal?.aborted) throw signal.reason;

            const absolute = resolveInside(directory, change.path);

            touched.push(change.path);

            if (change.content === null)
                await withRetry(() => fs.rm(absolute, { force: true }));
            else await writeFileAtomic(absolute, change.content);
        }
    } catch (error) {
        // 3. Roll back in reverse order; collect (not throw) secondary errors.
        /** @type {string[]} */
        const failures = [];

        for (const relative of touched.reverse()) {
            const entry = journal.find((item) => item.path === relative);
            const absolute = resolveInside(directory, relative);

            try {
                if (entry?.existed) {
                    const original = await readTextIfExists(
                        resolveInside(path.join(backup, "files"), relative),
                    );

                    await writeFileAtomic(absolute, original ?? "");
                } else {
                    await withRetry(() => fs.rm(absolute, { force: true }));
                }
            } catch (rollbackError) {
                failures.push(`${relative}: ${messageOf(rollbackError)}`);
            }
        }

        if (failures.length)
            throw new ToolError(
                `Sync failed and ${plural(failures.length, "file")} could not be restored.`,
                {
                    hint: `Originals are in ${backup}; or run \`git checkout -- <path>\`.`,
                    details: failures.join("\n"),
                    cause: error,
                },
            );

        throw error;
    }

    await pruneBackups(backupRoot);

    return { backup };
};

/**
 * Keep only the newest backups.
 *
 * @param {string} backupRoot - Backup directory.
 * @returns {Promise<void>}
 */
const pruneBackups = async (backupRoot) => {
    try {
        const entries = (await fs.readdir(backupRoot)).sort().reverse();

        await Promise.all(
            entries
                .slice(BACKUPS_TO_KEEP)
                .map((name) => removePath(path.join(backupRoot, name))),
        );
    } catch {
        // Pruning is housekeeping; never fail a sync over it.
    }
};

/**
 * Write review copies for conflicted files: `<file>.base`, `<file>.upstream`
 * and `<file>.merged` (non-code extensions, so linters, TypeScript and
 * Tailwind's class scanner ignore them), plus a CONFLICTS.md index.
 *
 * @param {object} input
 * @param {string} input.targetRoot - Absolute target directory.
 * @param {string} input.version - Target version.
 * @param {import("./plan.mjs").PlanEntry[]} input.conflicts - Conflicted entries.
 * @param {string} input.mode - Conflict mode used.
 * @returns {Promise<string>} Absolute workspace path.
 */
export const writeWorkspace = async ({
    targetRoot,
    version,
    conflicts,
    mode,
}) => {
    const root = path.join(targetRoot, WORKSPACE_NAME);
    const directory = path.join(root, version);

    // The workspace is regenerated each run; stale copies would mislead.
    await removePath(root);

    if (!conflicts.length) return directory;

    const lines = [
        `# Kumo ${version}: conflicts to resolve`,
        "",
        mode === "markers"
            ? "Conflict markers were written into the files below. Resolve each `<<<<<<<` … `>>>>>>>` block (VS Code shows *Accept Current / Incoming / Both*), then re-run `pnpm bump-kumo-ui` to confirm."
            : "The files below were left untouched. Use the copies here to port the upstream changes by hand, or re-run with `--conflicts markers`.",
        "",
        "Each file has `.base` (common ancestor), `.upstream` (new version) and `.merged` (merge with markers), all normalised to house style.",
        "",
        "| File | Hunks | Kind | Base |",
        "| --- | ---: | --- | --- |",
    ];

    for (const entry of conflicts) {
        const conflict = /** @type {import("./plan.mjs").ConflictDetail} */ (
            entry.conflict
        );

        for (const [suffix, text] of /** @type {const} */ ([
            ["base", conflict.base],
            ["upstream", conflict.upstream],
            ["merged", conflict.merged],
        ]))
            await writeFileAtomic(
                resolveInside(directory, `${entry.path}.${suffix}`),
                text,
            );

        lines.push(
            `| \`${entry.path}\` | ${conflict.unresolved} | ${conflict.kind} | ${conflict.baseVersion ?? "—"} |`,
        );
    }

    await writeFileAtomic(
        path.join(directory, "CONFLICTS.md"),
        `${lines.join("\n")}\n`,
    );
    // Keep generated review files out of git without editing .gitignore.
    await writeFileAtomic(path.join(root, ".gitignore"), "*\n");

    return directory;
};
