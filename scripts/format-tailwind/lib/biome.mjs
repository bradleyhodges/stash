/**
 * @file The Biome phase: runs `biome check` (with `--write --unsafe` unless
 * `--check` was given) using the workspace's own Biome binary, captures its
 * JSON report, and condenses it into something a human can act on.
 */

import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { BIOME, DEFAULT_IGNORES } from "../config.mjs";
import {
    isInside,
    messageOf,
    relativePosix,
    ToolError,
    toPosix,
    withRetry,
} from "./utils.mjs";

/**
 * @typedef {object} BiomeDiagnostic
 * @property {string} severity  `error`, `warning`, `info`, or `hint`.
 * @property {string} rule      Diagnostic category, e.g. `lint/a11y/...`.
 * @property {string} message   Diagnostic message.
 * @property {string | undefined} file Root-relative file, when known.
 * @property {number | undefined} line 1-based line, when known.
 * @property {number | undefined} column 1-based column, when known.
 */

/**
 * @typedef {object} BiomeSummary
 * @property {number} changed     Files Biome rewrote (or would rewrite).
 * @property {number} errors      Error diagnostics remaining.
 * @property {number} warnings    Warning diagnostics remaining.
 * @property {number} skipped     Files Biome skipped.
 * @property {BiomeDiagnostic[]} errorDiagnostics
 * @property {BiomeDiagnostic[]} warningDiagnostics
 * @property {{ rule: string, count: number }[]} warningRules Sorted by count.
 * @property {string[]} parseSkipped Files skipped for syntax errors.
 */

/**
 * @typedef {object} BiomePhaseResult
 * @property {string} version
 * @property {BiomeSummary | undefined} summary
 * @property {string | undefined} error   Tool failure, if any.
 * @property {string | undefined} details Captured output for failures.
 * @property {string[]} projects  Biome projects that were checked.
 * @property {number} durationMs
 * @property {boolean} aborted
 */

/** Keep at most this much of each output stream for error reports. */
const OUTPUT_LIMIT = 64 * 1024;

/** Spawn errors worth retrying (resource exhaustion, transient locks). */
const TRANSIENT_SPAWN_CODES = new Set([
    "EAGAIN",
    "EBUSY",
    "EMFILE",
    "ENFILE",
    "ENOMEM",
    "ETXTBSY",
]);

/** Biome configuration file names, in Biome's own lookup order. */
const CONFIG_NAMES = ["biome.json", "biome.jsonc"];

/** Directories never searched for nested Biome projects. */
const SKIPPED_DIRECTORIES = new Set(
    DEFAULT_IGNORES.filter((pattern) => pattern.endsWith("/")).map((pattern) =>
        pattern.slice(0, -1),
    ),
);

/**
 * Detect musl-based Linux (e.g. Alpine) without spawning `ldd`.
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
 * Locate the workspace's Biome binary. The native executable is preferred
 * over the Node launcher: it saves a process hop and, crucially, a timeout
 * or interrupt then terminates Biome itself instead of orphaning it.
 *
 * @param {string} root - Repository root.
 * @returns {Promise<{ command: string, prefix: string[], version: string }>}
 * @throws {ToolError} When Biome is not installed.
 */
export const resolveBiome = async (root) => {
    const rootRequire = createRequire(path.join(root, "package.json"));

    /** @type {string} */
    let manifestPath;

    try {
        manifestPath = rootRequire.resolve("@biomejs/biome/package.json");
    } catch (error) {
        throw new ToolError("Biome is not installed in this workspace.", {
            hint: "Run `pnpm install` at the repository root.",
            cause: error,
        });
    }

    const { version } = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    const biomeRequire = createRequire(manifestPath);

    // biome-ignore lint/suspicious/noUndeclaredEnvVars: The standalone formatter honours Biome's executable override outside Turbo.
    const biomeBinary = process.env.BIOME_BINARY;
    if (biomeBinary) return { command: biomeBinary, prefix: [], version };

    const platform = `${process.platform}-${process.arch}${isMusl() ? "-musl" : ""}`;
    const executable = process.platform === "win32" ? "biome.exe" : "biome";

    try {
        return {
            command: biomeRequire.resolve(
                `@biomejs/cli-${platform}/${executable}`,
            ),
            prefix: [],
            version,
        };
    } catch {
        // Fall back to the JavaScript launcher, which knows more platforms.
        return {
            command: process.execPath,
            prefix: [path.join(path.dirname(manifestPath), "bin", "biome")],
            version,
        };
    }
};

/**
 * Collect a stream's most recent bytes. Output is decoded once, at the end,
 * so multi-byte characters split across chunks are never corrupted.
 *
 * @param {number} limit - Maximum bytes to keep (the tail is kept).
 * @returns {{ push: (chunk: Buffer) => void, text: () => string }}
 */
const createCollector = (limit) => {
    /** @type {Buffer[]} */
    let chunks = [];
    let size = 0;

    return {
        push: (chunk) => {
            chunks.push(chunk);
            size += chunk.length;

            if (size <= limit) return;

            // Keep only the tail: that is where errors are reported.
            const joined = Buffer.concat(chunks);

            chunks = [joined.subarray(joined.length - limit)];
            size = limit;
        },
        text: () => Buffer.concat(chunks).toString("utf8"),
    };
};

/**
 * Spawn a process and capture its output (bounded, UTF-8 safe).
 *
 * @param {string} command - Executable.
 * @param {readonly string[]} args - Arguments.
 * @param {object} options
 * @param {string} options.cwd - Working directory.
 * @param {number} options.timeoutMs - Kill the process after this long.
 * @param {AbortSignal} options.signal - Kills the process when aborted.
 * @returns {Promise<{ code: number | null, signal: NodeJS.Signals | null, stdout: string, stderr: string, timedOut: boolean }>}
 */
const runProcess = (command, args, { cwd, timeoutMs, signal }) =>
    new Promise((resolve, reject) => {
        const stdout = createCollector(OUTPUT_LIMIT);
        const stderr = createCollector(OUTPUT_LIMIT);
        let timedOut = false;

        const child = spawn(command, args, {
            cwd,
            signal,
            shell: false,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, NO_COLOR: "1" },
        });

        const timer = setTimeout(() => {
            timedOut = true;
            child.kill();
        }, timeoutMs);

        child.stdout?.on("data", stdout.push);
        child.stderr?.on("data", stderr.push);

        child.once("error", (error) => {
            clearTimeout(timer);
            reject(error);
        });

        child.once("close", (code, exitSignal) => {
            clearTimeout(timer);
            resolve({
                code,
                signal: exitSignal,
                stdout: stdout.text(),
                stderr: stderr.text(),
                timedOut,
            });
        });
    });

/**
 * Validate and condense Biome's JSON report.
 *
 * @param {unknown} raw - Parsed JSON report.
 * @param {string} root - Repository root (for relative paths).
 * @returns {BiomeSummary} The condensed summary.
 * @throws {Error} When the report does not have the expected shape.
 */
export const summariseBiomeReport = (raw, root) => {
    const report = /** @type {any} */ (raw);
    const summary = report?.summary;

    if (!summary || !Array.isArray(report?.diagnostics))
        throw new Error(
            "Unexpected Biome report format (the JSON reporter is experimental and may have changed).",
        );

    for (const key of ["errors", "warnings"])
        if (!Number.isSafeInteger(summary[key]) || summary[key] < 0)
            throw new Error(
                `Unexpected Biome report: summary.${key} is invalid.`,
            );

    /**
     * Normalise a diagnostic position (Biome reports 0 for "unknown").
     *
     * @param {unknown} value - Raw position.
     * @returns {number | undefined} A 1-based position or `undefined`.
     */
    const position = (value) =>
        typeof value === "number" && Number.isSafeInteger(value) && value > 0
            ? value
            : undefined;

    /** @type {BiomeDiagnostic[]} */
    const diagnostics = report.diagnostics.map(
        (/** @type {any} */ diagnostic) => {
            const file = diagnostic?.location?.path;

            return {
                severity: String(diagnostic?.severity ?? "error"),
                rule: String(diagnostic?.category ?? "uncategorized"),
                message: String(diagnostic?.message ?? "").trim(),
                file:
                    typeof file === "string"
                        ? toPosix(
                              path.isAbsolute(file)
                                  ? path.relative(root, file)
                                  : file,
                          )
                        : undefined,
                line: position(diagnostic?.location?.start?.line),
                column: position(diagnostic?.location?.start?.column),
            };
        },
    );

    const errorDiagnostics = diagnostics.filter(
        (diagnostic) => diagnostic.severity === "error",
    );
    const warningDiagnostics = diagnostics.filter(
        (diagnostic) => diagnostic.severity === "warning",
    );

    // Group warnings by rule so the most common offenders surface first.
    /** @type {Map<string, number>} */
    const counts = new Map();

    for (const diagnostic of warningDiagnostics)
        counts.set(diagnostic.rule, (counts.get(diagnostic.rule) ?? 0) + 1);

    const warningRules = [...counts]
        .map(([rule, count]) => ({ rule, count }))
        .sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule));

    const parseSkipped = diagnostics
        .filter(
            (diagnostic) =>
                diagnostic.rule === "parse" &&
                /skipped/i.test(diagnostic.message) &&
                diagnostic.file,
        )
        .map((diagnostic) => /** @type {string} */ (diagnostic.file));

    return {
        changed: Number.isSafeInteger(summary.changed) ? summary.changed : 0,
        errors: summary.errors,
        warnings: summary.warnings,
        skipped: Number.isSafeInteger(summary.skipped) ? summary.skipped : 0,
        errorDiagnostics,
        warningDiagnostics,
        warningRules,
        parseSkipped,
    };
};

/**
 * @typedef {object} BiomeRun
 * @property {string} label  Root-relative project directory (`.` for root).
 * @property {string} cwd    Absolute working directory for the run.
 * @property {string[]} paths Paths, relative to `cwd`, to check.
 */

/**
 * Whether a directory holds a Biome configuration that declares itself a
 * project root (Biome's default unless `"root": false` is set).
 *
 * @param {string} directory - Absolute directory.
 * @returns {Promise<boolean>} `true` for a standalone Biome project.
 */
const hasRootConfig = async (directory) => {
    for (const name of CONFIG_NAMES) {
        let text;

        try {
            text = await fs.readFile(path.join(directory, name), "utf8");
        } catch {
            continue;
        }

        // A regular expression is deliberate: JSONC comments and the
        // `$schema` URL make a naive comment-stripping parse unreliable.
        return !/"root"\s*:\s*false/.test(text);
    }

    return false;
};

/**
 * Find standalone Biome projects (nested root configurations) beneath
 * `directory`, without descending into dependencies, build output, links,
 * or the projects themselves.
 *
 * @param {string} directory - Absolute directory to search.
 * @param {boolean} [isTop=true] - Whether this is the search root (whose
 *        own configuration does not count as nested).
 * @returns {Promise<string[]>} Absolute project directories.
 */
export const findNestedProjects = async (directory, isTop = true) => {
    if (!isTop && (await hasRootConfig(directory))) return [directory];

    let entries;

    try {
        entries = await fs.readdir(directory, { withFileTypes: true });
    } catch {
        return [];
    }

    const children = entries.filter(
        (entry) =>
            entry.isDirectory() &&
            !entry.isSymbolicLink() &&
            !SKIPPED_DIRECTORIES.has(entry.name),
    );

    const nested = await Promise.all(
        children.map((entry) =>
            findNestedProjects(path.join(directory, entry.name), false),
        ),
    );

    return nested.flat().sort();
};

/**
 * Split a Biome invocation into one run per Biome project.
 *
 * Biome 2 refuses to run when it meets a second root configuration inside
 * the paths it scans (for example a Worker that is its own repository with
 * its own `biome.json`). Such directories are therefore checked in a
 * separate run, from their own directory and with their own configuration,
 * exactly as their own `lint` scripts do. The root run receives the
 * remaining paths: any directory that contains a nested project is expanded
 * into its children, minus the project, so nothing else is skipped.
 *
 * @param {string} root - Repository root.
 * @param {readonly string[]} paths - Root-relative paths to check.
 * @returns {Promise<BiomeRun[]>} Runs, root project first.
 */
export const planBiomeRuns = async (root, paths) => {
    const requested = paths.map((value) => path.resolve(root, value));
    const nested = new Set(
        (
            await Promise.all(
                requested.map(async (absolute) =>
                    absolute !== root && (await hasRootConfig(absolute))
                        ? [absolute]
                        : findNestedProjects(absolute),
                ),
            )
        ).flat(),
    );

    /**
     * Expand a directory into root-relative paths that avoid every nested
     * project inside it.
     *
     * @param {string} directory - Absolute directory to expand.
     * @returns {Promise<string[]>} Root-relative paths.
     */
    const complement = async (directory) => {
        const entries = await fs.readdir(directory, { withFileTypes: true });

        /** @type {string[]} */
        const result = [];

        for (const entry of entries.sort((a, b) =>
            a.name.localeCompare(b.name),
        )) {
            if (entry.isSymbolicLink()) continue;
            if (entry.isDirectory() && SKIPPED_DIRECTORIES.has(entry.name))
                continue;

            const absolute = path.join(directory, entry.name);

            if (nested.has(absolute)) continue;

            const containsProject = [...nested].some((project) =>
                isInside(absolute, project),
            );

            if (entry.isDirectory() && containsProject)
                result.push(...(await complement(absolute)));
            else result.push(relativePosix(root, absolute));
        }

        return result;
    };

    /** @type {string[]} */
    const rootPaths = [];

    for (const absolute of requested) {
        if (nested.has(absolute)) continue;

        const containsProject = [...nested].some((project) =>
            isInside(absolute, project),
        );

        if (containsProject) rootPaths.push(...(await complement(absolute)));
        else rootPaths.push(relativePosix(root, absolute));
    }

    return [
        ...(rootPaths.length
            ? [{ label: ".", cwd: root, paths: [...new Set(rootPaths)] }]
            : []),
        ...[...nested].sort().map((project) => ({
            label: relativePosix(root, project),
            cwd: project,
            paths: ["."],
        })),
    ];
};

/**
 * Run one Biome invocation and parse its report.
 *
 * @param {object} input
 * @param {BiomeRun} input.run - What to check, and from where.
 * @param {string} input.root - Repository root (for reporting paths).
 * @param {boolean} input.check - Report only; do not write.
 * @param {AbortSignal} input.signal - Interrupt signal.
 * @param {{ command: string, prefix: string[], version: string }} input.biome
 * @returns {Promise<{ summary?: BiomeSummary, error?: string, details?: string, aborted: boolean }>}
 */
const runBiomeOnce = async ({ run, root, check, signal, biome }) => {
    const scratch = await fs.mkdtemp(
        path.join(os.tmpdir(), "format-tailwind-biome-"),
    );
    const reportFile = path.join(scratch, "report.json");
    const args = [
        ...biome.prefix,
        "check",
        ...(check ? [] : BIOME.writeArgs),
        ...BIOME.commonArgs,
        ...BIOME.skip.map((rule) => `--skip=${rule}`),
        "--colors=off",
        "--max-diagnostics=none",
        "--reporter=json",
        `--reporter-file=${reportFile}`,
        ...run.paths,
    ];

    try {
        const result = await withRetry(
            () =>
                runProcess(biome.command, args, {
                    cwd: run.cwd,
                    timeoutMs: BIOME.timeoutMs,
                    signal,
                }),
            {
                retries: 2,
                baseDelayMs: 250,
                signal,
                shouldRetry: (error) =>
                    TRANSIENT_SPAWN_CODES.has(
                        /** @type {NodeJS.ErrnoException} */ (error)?.code ??
                            "",
                    ),
            },
        );

        const details = [result.stderr, result.stdout]
            .filter(Boolean)
            .join("\n")
            .trim();

        if (result.timedOut)
            return {
                error: `Biome timed out after ${Math.round(BIOME.timeoutMs / 60_000)} minutes.`,
                details,
                aborted: false,
            };

        // Biome exits 0 when clean and 1 when errors remain; anything else
        // (crashes, kills, bad arguments) is a tool failure.
        if (result.signal || (result.code !== 0 && result.code !== 1))
            return {
                error: `Biome exited unexpectedly (${result.signal ?? `code ${result.code}`}).`,
                details,
                aborted: signal.aborted,
            };

        let raw;

        try {
            raw = JSON.parse(await fs.readFile(reportFile, "utf8"));
        } catch {
            // No report means Biome stopped before checking anything, which
            // in practice is a configuration problem it printed itself.
            return {
                error: "Biome stopped before checking any files (usually a configuration error).",
                details,
                aborted: false,
            };
        }

        const summary = summariseBiomeReport(raw, run.cwd);

        // Report every path relative to the repository root.
        const prefix = relativePosix(root, run.cwd);

        if (prefix !== ".") {
            for (const diagnostic of [
                ...summary.errorDiagnostics,
                ...summary.warningDiagnostics,
            ])
                if (diagnostic.file)
                    diagnostic.file = path.posix.join(prefix, diagnostic.file);

            summary.parseSkipped = summary.parseSkipped.map((file) =>
                path.posix.join(prefix, file),
            );
        }

        if (result.code === 1 && summary.errors === 0)
            return {
                summary,
                error: "Biome failed without reporting any errors.",
                details,
                aborted: false,
            };

        return { summary, aborted: false };
    } catch (error) {
        if (signal.aborted) return { aborted: true };

        const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;

        return {
            error:
                code === "ENOENT"
                    ? "The Biome executable could not be started. Run `pnpm install` to restore it."
                    : `Biome could not be run: ${messageOf(error)}`,
            aborted: false,
        };
    } finally {
        await fs
            .rm(scratch, { recursive: true, force: true })
            .catch(() => undefined);
    }
};

/**
 * Combine per-project summaries into one.
 *
 * @param {readonly BiomeSummary[]} summaries - Summaries to merge.
 * @returns {BiomeSummary | undefined} The merged summary.
 */
const mergeSummaries = (summaries) => {
    if (!summaries.length) return undefined;

    /** @type {Map<string, number>} */
    const rules = new Map();

    for (const summary of summaries)
        for (const { rule, count } of summary.warningRules)
            rules.set(rule, (rules.get(rule) ?? 0) + count);

    return {
        changed: summaries.reduce((sum, item) => sum + item.changed, 0),
        errors: summaries.reduce((sum, item) => sum + item.errors, 0),
        warnings: summaries.reduce((sum, item) => sum + item.warnings, 0),
        skipped: summaries.reduce((sum, item) => sum + item.skipped, 0),
        errorDiagnostics: summaries.flatMap((item) => item.errorDiagnostics),
        warningDiagnostics: summaries.flatMap(
            (item) => item.warningDiagnostics,
        ),
        warningRules: [...rules]
            .map(([rule, count]) => ({ rule, count }))
            .sort((a, b) => b.count - a.count || a.rule.localeCompare(b.rule)),
        parseSkipped: summaries.flatMap((item) => item.parseSkipped),
    };
};

/**
 * Run Biome over `paths`, one invocation per Biome project.
 *
 * @param {object} input
 * @param {string} input.root - Repository root.
 * @param {readonly string[]} input.paths - Root-relative paths to check.
 * @param {boolean} input.check - Report only; do not write.
 * @param {AbortSignal} input.signal - Interrupt signal.
 * @param {import("./reporter.mjs").Reporter} input.reporter - UI.
 * @param {{ command: string, prefix: string[], version: string }} input.biome
 *        Resolved binary (see {@link resolveBiome}).
 * @returns {Promise<BiomePhaseResult>}
 */
export const runBiomePhase = async ({
    root,
    paths,
    check,
    signal,
    reporter,
    biome,
}) => {
    const started = performance.now();
    const verb = check ? "checking" : "fixing";
    const spinner = reporter.spinner(`Biome ${verb}…`);
    let label = "";

    // Keep the spinner informative on long runs.
    const ticker = setInterval(() => {
        spinner.update(
            `Biome ${verb} ${label}… ${reporter.dim(`${Math.round((performance.now() - started) / 1000)}s`)}`,
        );
    }, 1000);

    /** @type {BiomeSummary[]} */
    const summaries = [];

    /** @type {{ label: string, error: string, details?: string }[]} */
    const failures = [];

    /** @type {string[]} */
    let projects = [];
    let aborted = false;

    try {
        const runs = await planBiomeRuns(root, paths);

        projects = runs.map((run) =>
            run.label === "." ? "repository" : run.label,
        );

        for (const run of runs) {
            if (signal.aborted) {
                aborted = true;
                break;
            }

            label =
                run.label !== "."
                    ? `${run.label} (own config)`
                    : paths.length === 1 && paths[0] === "."
                      ? "repository"
                      : paths.join(", ");
            spinner.update(`Biome ${verb} ${label}…`);

            const outcome = await runBiomeOnce({
                run,
                root,
                check,
                signal,
                biome,
            });

            if (outcome.aborted) {
                aborted = true;
                break;
            }

            if (outcome.summary) summaries.push(outcome.summary);
            if (outcome.error)
                failures.push({
                    label: run.label === "." ? "repository" : run.label,
                    error: outcome.error,
                    details: outcome.details,
                });
        }
    } catch (error) {
        failures.push({
            label: "repository",
            error: `Biome could not be planned: ${messageOf(error)}`,
        });
    } finally {
        clearInterval(ticker);
        spinner.stop();
    }

    return {
        version: biome.version,
        summary: mergeSummaries(summaries),
        error: failures.length
            ? failures
                  .map((failure) =>
                      projects.length > 1
                          ? `${failure.label}: ${failure.error}`
                          : failure.error,
                  )
                  .join(" ")
            : undefined,
        details:
            failures
                .map((failure) => failure.details)
                .filter(Boolean)
                .join("\n") || undefined,
        projects,
        durationMs: performance.now() - started,
        aborted: aborted || signal.aborted,
    };
};
