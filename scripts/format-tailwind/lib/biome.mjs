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

import { BIOME } from "../config.mjs";
import { messageOf, ToolError, toPosix, withRetry } from "./utils.mjs";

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

    // Respect the same override the official launcher honours.
    if (process.env.BIOME_BINARY)
        return { command: process.env.BIOME_BINARY, prefix: [], version };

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
 * Run Biome.
 *
 * @param {object} input
 * @param {string} input.root - Repository root (Biome's working directory).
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
    const scratch = await fs.mkdtemp(
        path.join(os.tmpdir(), "format-tailwind-biome-"),
    );
    const reportFile = path.join(scratch, "report.json");
    const scopeLabel =
        paths.length === 1 && paths[0] === "."
            ? "repository"
            : paths.join(", ");
    const spinner = reporter.spinner(
        `Biome ${check ? "checking" : "fixing"} ${scopeLabel}…`,
    );

    // Keep the spinner informative on long runs.
    const ticker = setInterval(() => {
        spinner.update(
            `Biome ${check ? "checking" : "fixing"} ${scopeLabel}… ${reporter.dim(`${Math.round((performance.now() - started) / 1000)}s`)}`,
        );
    }, 1000);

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
        ...paths,
    ];

    try {
        const result = await withRetry(
            () =>
                runProcess(biome.command, args, {
                    cwd: root,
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
        const durationMs = performance.now() - started;

        // Biome exits 0 when clean and 1 when errors remain; anything else
        // (crashes, kills, bad arguments) is a tool failure.
        if (result.timedOut)
            return {
                version: biome.version,
                summary: undefined,
                error: `Biome timed out after ${Math.round(BIOME.timeoutMs / 60_000)} minutes.`,
                details,
                durationMs,
                aborted: false,
            };

        if (result.signal || (result.code !== 0 && result.code !== 1))
            return {
                version: biome.version,
                summary: undefined,
                error: `Biome exited unexpectedly (${result.signal ?? `code ${result.code}`}).`,
                details,
                durationMs,
                aborted: signal.aborted,
            };

        let raw;

        try {
            raw = JSON.parse(await fs.readFile(reportFile, "utf8"));
        } catch (error) {
            return {
                version: biome.version,
                summary: undefined,
                error: `Biome did not produce a readable report (${messageOf(error)}).`,
                details,
                durationMs,
                aborted: false,
            };
        }

        const summary = summariseBiomeReport(raw, root);

        if (result.code === 1 && summary.errors === 0)
            return {
                version: biome.version,
                summary,
                error: "Biome failed without reporting any errors.",
                details,
                durationMs,
                aborted: false,
            };

        return {
            version: biome.version,
            summary,
            error: undefined,
            details: undefined,
            durationMs,
            aborted: false,
        };
    } catch (error) {
        const durationMs = performance.now() - started;

        if (signal.aborted)
            return {
                version: biome.version,
                summary: undefined,
                error: undefined,
                details: undefined,
                durationMs,
                aborted: true,
            };

        const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;

        return {
            version: biome.version,
            summary: undefined,
            error:
                code === "ENOENT"
                    ? "The Biome executable could not be started. Run `pnpm install` to restore it."
                    : `Biome could not be run: ${messageOf(error)}`,
            details: undefined,
            durationMs,
            aborted: false,
        };
    } finally {
        clearInterval(ticker);
        spinner.stop();
        await fs
            .rm(scratch, { recursive: true, force: true })
            .catch(() => undefined);
    }
};
