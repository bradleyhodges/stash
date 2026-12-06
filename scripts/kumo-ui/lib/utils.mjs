/**
 * @file Shared, dependency-free helpers: error types, retries, bounded
 * concurrency, child processes, hashing, text normalisation, atomic writes,
 * globbing and semantic-version handling.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/** Raised for invalid invocations or unsafe repository state (exit 2). */
export class UsageError extends Error {
    /**
     * @param {string} message - What is wrong.
     * @param {{ hint?: string }} [details] - How to fix it.
     */
    constructor(message, { hint } = {}) {
        super(message);
        this.name = "UsageError";
        this.hint = hint;
    }
}

/** Raised when an external tool (git, the registry, a formatter) fails. */
export class ToolError extends Error {
    /**
     * @param {string} message - What failed.
     * @param {{ hint?: string, cause?: unknown, details?: string }} [extra]
     */
    constructor(message, { hint, cause, details } = {}) {
        super(message, { cause });
        this.name = "ToolError";
        this.hint = hint;
        this.details = details;
    }
}

/** Used as an abort reason when the user interrupts the run. */
export class InterruptError extends Error {
    /** @param {string} signal - Signal that triggered the interrupt. */
    constructor(signal) {
        super(`Interrupted by ${signal}.`);
        this.name = "InterruptError";
        this.signal = signal;
    }
}

/**
 * File-system error codes worth retrying. On Windows, anti-virus scanners,
 * indexers and editors hold short-lived locks that surface as EPERM/EACCES/
 * EBUSY; on POSIX, EPERM and EACCES are permanent.
 */
const TRANSIENT_FS_CODES = new Set(["EBUSY", "EAGAIN", "EMFILE", "ENFILE"]);
const WINDOWS_TRANSIENT_FS_CODES = new Set(["EPERM", "EACCES", "UNKNOWN"]);

/**
 * Decide whether a file-system error is likely to succeed on retry.
 *
 * @param {unknown} error - Error thrown by a file-system call.
 * @returns {boolean} `true` when retrying is sensible.
 */
export const isTransientFsError = (error) => {
    const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;

    if (!code) return false;
    if (TRANSIENT_FS_CODES.has(code)) return true;

    return process.platform === "win32" && WINDOWS_TRANSIENT_FS_CODES.has(code);
};

/**
 * Resolve after `ms` milliseconds, or reject early when `signal` aborts.
 *
 * @param {number} ms - Delay in milliseconds.
 * @param {AbortSignal} [signal] - Optional abort signal.
 * @returns {Promise<void>}
 */
export const delay = (ms, signal) =>
    new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(signal.reason);
            return;
        }

        const onAbort = () => {
            clearTimeout(timer);
            reject(signal?.reason);
        };

        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);

        signal?.addEventListener("abort", onAbort, { once: true });
    });

/**
 * Run an operation, retrying failures accepted by `shouldRetry` with
 * exponential back-off and jitter.
 *
 * @template T
 * @param {(attempt: number) => Promise<T>} operation - Work to attempt.
 * @param {object} [options]
 * @param {number} [options.retries=4] - Additional attempts after the first.
 * @param {number} [options.baseDelayMs=50] - Delay before the first retry.
 * @param {number} [options.maxDelayMs=4000] - Upper bound for any delay.
 * @param {(error: unknown) => boolean} [options.shouldRetry] - Retry filter.
 * @param {(error: unknown, attempt: number) => void} [options.onRetry]
 *        Called before each retry (for logging).
 * @param {AbortSignal} [options.signal] - Stops retrying when aborted.
 * @returns {Promise<T>} The operation's result.
 */
export const withRetry = async (
    operation,
    {
        retries = 4,
        baseDelayMs = 50,
        maxDelayMs = 4000,
        shouldRetry = isTransientFsError,
        onRetry,
        signal,
    } = {},
) => {
    for (let attempt = 0; ; attempt++) {
        try {
            return await operation(attempt);
        } catch (error) {
            if (attempt >= retries || signal?.aborted || !shouldRetry(error))
                throw error;

            onRetry?.(error, attempt + 1);

            const exponential = Math.min(
                maxDelayMs,
                baseDelayMs * 2 ** attempt,
            );

            await delay(
                Math.round(exponential + exponential * 0.5 * Math.random()),
                signal,
            );
        }
    }
};

/**
 * Map `items` through `worker` with at most `concurrency` in flight,
 * preserving order. Stops scheduling new work once `signal` aborts; the
 * first worker error rejects the whole pool after in-flight work settles.
 *
 * @template T, R
 * @param {readonly T[]} items - Inputs.
 * @param {number} concurrency - Maximum parallel workers (>= 1).
 * @param {(item: T, index: number) => Promise<R>} worker - Item handler.
 * @param {AbortSignal} [signal] - Stops scheduling when aborted.
 * @returns {Promise<R[]>} Results, in input order.
 */
export const mapPool = async (items, concurrency, worker, signal) => {
    /** @type {R[]} */
    const results = new Array(items.length);
    let next = 0;
    /** @type {unknown} */
    let failure;
    let failed = false;

    const lane = async () => {
        while (next < items.length && !failed) {
            if (signal?.aborted) throw signal.reason;

            const index = next++;

            try {
                results[index] = await worker(
                    /** @type {T} */ (items[index]),
                    index,
                );
            } catch (error) {
                if (!failed) {
                    failed = true;
                    failure = error;
                }
            }
        }
    };

    const lanes = Math.max(
        1,
        Math.min(Math.floor(concurrency) || 1, items.length),
    );

    await Promise.all(Array.from({ length: lanes }, lane));

    if (failed) throw failure;

    return results;
};

/** Bytes of stdout/stderr retained per child process. */
const OUTPUT_LIMIT = 32 * 1024 * 1024;

/**
 * @typedef {object} ProcessResult
 * @property {number | null} code     Exit code (null when killed).
 * @property {string} stdout          Captured standard output (UTF-8).
 * @property {string} stderr          Captured standard error (UTF-8).
 * @property {boolean} timedOut       Whether the time budget was exceeded.
 */

/**
 * Spawn a process without a shell, optionally feeding `input` on stdin, and
 * capture its output. Never rejects for a non-zero exit; callers decide.
 *
 * @param {string} command - Executable (never interpreted by a shell).
 * @param {readonly string[]} args - Arguments.
 * @param {object} [options]
 * @param {string} [options.cwd] - Working directory.
 * @param {string} [options.input] - Text written to stdin.
 * @param {number} [options.timeoutMs=60000] - Kill the process after this.
 * @param {AbortSignal} [options.signal] - Kills the process when aborted.
 * @param {NodeJS.ProcessEnv} [options.env] - Extra environment variables.
 * @returns {Promise<ProcessResult>}
 */
export const runProcess = (
    command,
    args,
    { cwd, input, timeoutMs = 60_000, signal, env } = {},
) =>
    new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(signal.reason);
            return;
        }

        /** @type {Buffer[]} */
        const out = [];
        /** @type {Buffer[]} */
        const err = [];
        let outBytes = 0;
        let errBytes = 0;
        let timedOut = false;
        let settled = false;
        /** @type {ReturnType<typeof setTimeout> | undefined} */
        let stopTimer;
        const windows = process.platform === "win32";

        const child = spawn(command, args, {
            cwd,
            shell: false,
            detached: !windows,
            windowsHide: true,
            stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
            env: { ...process.env, NO_COLOR: "1", ...env },
        });

        const signalGroup = (/** @type {NodeJS.Signals} */ name) => {
            if (!child.pid) return;
            try {
                process.kill(-child.pid, name);
            } catch {
                // The process group may already have exited.
            }
        };

        const finish = (/** @type {() => void} */ action) => {
            if (settled) return;

            settled = true;
            clearTimeout(timer);
            clearTimeout(stopTimer);
            signal?.removeEventListener("abort", onAbort);
            action();
        };

        const finishResult = (/** @type {number | null} */ code) =>
            finish(() => {
                if (signal?.aborted) {
                    reject(signal.reason);
                    return;
                }

                resolve({
                    code,
                    stdout: Buffer.concat(out).toString("utf8"),
                    stderr: Buffer.concat(err).toString("utf8"),
                    timedOut,
                });
            });

        const stop = () => {
            if (settled || stopTimer) return;
            if (windows && child.pid) {
                const killer = spawn(
                    path.join(
                        // biome-ignore lint/suspicious/noUndeclaredEnvVars: The standalone CLI uses Windows' system tool outside Turbo.
                        process.env.SystemRoot ?? "C:\\Windows",
                        "System32",
                        "taskkill.exe",
                    ),
                    ["/PID", String(child.pid), "/T", "/F"],
                    {
                        stdio: "ignore",
                        windowsHide: true,
                    },
                );
                killer.once("error", () => child.kill("SIGKILL"));
                killer.unref();
            } else if (!windows) signalGroup("SIGTERM");

            // A descendant may retain the pipes even when the main program has exited.
            stopTimer = setTimeout(() => {
                if (!windows) signalGroup("SIGKILL");
                else if (child.exitCode === null) child.kill("SIGKILL");
                child.stdin?.destroy();
                child.stdout?.destroy();
                child.stderr?.destroy();
                child.unref();
                finishResult(null);
            }, 1000);
        };

        const onAbort = () => stop();
        const timer = setTimeout(() => {
            timedOut = true;
            stop();
        }, timeoutMs);
        signal?.addEventListener("abort", onAbort, { once: true });

        child.stdout?.on("data", (/** @type {Buffer} */ chunk) => {
            if (outBytes < OUTPUT_LIMIT) out.push(chunk);
            outBytes += chunk.length;
        });
        child.stderr?.on("data", (/** @type {Buffer} */ chunk) => {
            if (errBytes < OUTPUT_LIMIT) err.push(chunk);
            errBytes += chunk.length;
        });

        child.once("error", (error) => finish(() => reject(error)));
        child.once("close", finishResult);
        if (signal?.aborted) onAbort();

        if (input !== undefined && child.stdin) {
            // A child that exits before reading stdin raises EPIPE; the exit
            // status is the meaningful signal, so the write error is ignored.
            child.stdin.on("error", () => undefined);
            child.stdin.end(input, "utf8");
        }
    });

/**
 * SHA-512 digest of text, as lowercase hex.
 *
 * @param {string | Uint8Array} value - Content to hash.
 * @returns {string} 128-character hex digest.
 */
export const sha512 = (value) =>
    createHash("sha512").update(value).digest("hex");

/**
 * Convert a platform path to forward slashes.
 *
 * @param {string} value - Any path.
 * @returns {string} The path with `/` separators.
 */
export const toPosix = (value) => value.split(path.sep).join("/");

/**
 * Resolve a POSIX relative path beneath `root`, refusing anything that would
 * escape it (absolute paths, `..` segments, drive letters, NUL bytes).
 *
 * @param {string} root - Absolute base directory.
 * @param {string} relative - POSIX path relative to `root`.
 * @returns {string} Absolute platform path.
 * @throws {ToolError} When the path would escape `root`.
 */
export const resolveInside = (root, relative) => {
    const segments = relative.split("/");

    if (
        !relative ||
        relative.includes("\0") ||
        relative.includes("\\") ||
        path.posix.isAbsolute(relative) ||
        /^[a-z]:/i.test(relative) ||
        segments.some((segment) => segment === ".." || segment === "")
    )
        throw new ToolError(`Refusing unsafe path "${relative}".`);

    return path.join(root, ...segments);
};

/**
 * @typedef {object} DecodedText
 * @property {string} text  Content with LF line endings and no BOM.
 * @property {"lf" | "crlf"} eol  Dominant line ending of the original.
 * @property {boolean} bom  Whether the original started with a UTF-8 BOM.
 */

/**
 * Normalise text for comparison: strip a BOM and convert CRLF/CR to LF,
 * remembering what was there so it can be restored on write.
 *
 * @param {string} raw - Original text.
 * @returns {DecodedText} The canonical form plus restoration hints.
 */
export const decodeText = (raw) => {
    const bom = raw.charCodeAt(0) === 0xfeff;
    const body = bom ? raw.slice(1) : raw;
    const crlf = (body.match(/\r\n/g) ?? []).length;
    const lf = (body.match(/\n/g) ?? []).length - crlf;

    return {
        text: body.replace(/\r\n?/g, "\n"),
        eol: crlf > lf ? "crlf" : "lf",
        bom,
    };
};

/**
 * Re-apply line endings and BOM to canonical (LF, no BOM) text.
 *
 * @param {string} text - Canonical text.
 * @param {{ eol?: "lf" | "crlf", bom?: boolean }} [style] - Target style.
 * @returns {string} Text ready to write.
 */
export const encodeText = (text, { eol = "lf", bom = false } = {}) =>
    `${bom ? "﻿" : ""}${eol === "crlf" ? text.replace(/\n/g, "\r\n") : text}`;

/** Strict decoder that refuses to round-trip invalid UTF-8. */
const UTF8 = new TextDecoder("utf-8", { fatal: true });

/**
 * Read a UTF-8 text file, returning `null` when it does not exist.
 *
 * @param {string} file - Absolute path.
 * @param {number} [maxBytes] - Refuse files larger than this.
 * @returns {Promise<string | null>} Raw text, or `null` when absent.
 * @throws {ToolError} For non-files, oversized files and invalid UTF-8.
 */
export const readTextIfExists = async (
    file,
    maxBytes = Number.POSITIVE_INFINITY,
) => {
    /** @type {Buffer} */
    let bytes;

    try {
        const stat = await withRetry(() => fs.stat(file));

        if (!stat.isFile())
            throw new ToolError(`${file} is not a regular file.`);
        if (stat.size > maxBytes)
            throw new ToolError(
                `${file} exceeds ${maxBytes} bytes; refusing to sync it.`,
            );

        bytes = await withRetry(() => fs.readFile(file));
    } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error)?.code === "ENOENT")
            return null;
        throw error;
    }

    try {
        return UTF8.decode(bytes);
    } catch (error) {
        throw new ToolError(
            `${file} is not valid UTF-8; refusing to sync it.`,
            {
                cause: error,
            },
        );
    }
};

/**
 * Write a file atomically: write a sibling temporary file, then rename it
 * over the destination so readers never observe a partial write. Windows
 * file locks are retried with back-off.
 *
 * @param {string} destination - Final path.
 * @param {string} contents - UTF-8 text.
 * @returns {Promise<void>}
 */
export const writeFileAtomic = async (destination, contents) => {
    const temporary = `${destination}.${process.pid}.${Date.now().toString(36)}.tmp`;

    await withRetry(() =>
        fs.mkdir(path.dirname(destination), { recursive: true }),
    );

    // Preserve the permission bits of an existing file (the rename would
    // otherwise reset them to the umask default, e.g. 755 → 644).
    const mode = await fs
        .stat(destination)
        .then((stat) => stat.mode & 0o7777)
        .catch(() => undefined);

    try {
        await withRetry(() =>
            fs.writeFile(temporary, contents, { encoding: "utf8", flag: "wx" }),
        );
        if (mode !== undefined && process.platform !== "win32")
            await fs.chmod(temporary, mode).catch(() => undefined);
        await withRetry(() => fs.rename(temporary, destination));
    } finally {
        await fs.rm(temporary, { force: true }).catch(() => undefined);
    }
};

/**
 * Remove a file or directory tree, tolerating Windows locks.
 *
 * @param {string} target - Path to remove.
 * @returns {Promise<void>}
 */
export const removePath = (target) =>
    withRetry(() =>
        fs.rm(target, {
            force: true,
            recursive: true,
            maxRetries: 3,
            retryDelay: 100,
        }),
    );

/**
 * Convert a glob to a regular expression. Supports `**` (any depth,
 * including none), `*` and `?` (within one segment), `{a,b}` alternation
 * and `[...]` classes. Patterns are matched against POSIX relative paths.
 *
 * @param {string} glob - Pattern such as `components/foo/**` or `**\/*.css`.
 * @returns {RegExp} Anchored regular expression.
 */
export const globToRegExp = (glob) => {
    let source = "";
    let braceDepth = 0;

    for (let index = 0; index < glob.length; index++) {
        const char = /** @type {string} */ (glob[index]);

        if (char === "*") {
            if (glob[index + 1] === "*") {
                const atSegmentStart = index === 0 || glob[index - 1] === "/";
                const atSegmentEnd =
                    glob[index + 2] === "/" || index + 2 === glob.length;

                index++;

                if (atSegmentStart && glob[index + 1] === "/") {
                    // `**/` matches zero or more whole directories.
                    source += "(?:[^/]+/)*";
                    index++;
                } else if (atSegmentStart && atSegmentEnd) {
                    source += ".*";
                } else {
                    source += "[^/]*";
                }
            } else {
                source += "[^/]*";
            }
        } else if (char === "?") {
            source += "[^/]";
        } else if (char === "{") {
            braceDepth++;
            source += "(?:";
        } else if (char === "}" && braceDepth > 0) {
            braceDepth--;
            source += ")";
        } else if (char === "," && braceDepth > 0) {
            source += "|";
        } else if (char === "[") {
            const end = glob.indexOf("]", index + 1);

            if (end === -1) {
                source += "\\[";
            } else {
                const body = glob.slice(index + 1, end).replace(/\\/g, "\\\\");

                source += `[${body.startsWith("!") ? `^${body.slice(1)}` : body}]`;
                index = end;
            }
        } else {
            source += char.replace(/[.+^$()|\\/]/g, "\\$&");
        }
    }

    if (braceDepth !== 0)
        throw new UsageError(`Unbalanced braces in glob "${glob}".`);

    return new RegExp(`^${source}$`);
};

/**
 * Build a predicate that matches a path against any of several globs.
 *
 * @param {readonly string[]} globs - Patterns (empty matches nothing).
 * @returns {(relative: string) => boolean} Matcher.
 */
export const createMatcher = (globs) => {
    const expressions = globs.map(globToRegExp);

    return (relative) =>
        expressions.some((expression) => expression.test(relative));
};

/**
 * @typedef {object} SemVer
 * @property {number} major
 * @property {number} minor
 * @property {number} patch
 * @property {string[]} prerelease
 */

const SEMVER =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-z-][0-9a-z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-z-][0-9a-z-]*))*))?(?:\+[0-9a-z-]+(?:\.[0-9a-z-]+)*)?$/i;

/**
 * Parse a strict semantic version.
 *
 * @param {string} value - Candidate version.
 * @returns {SemVer | null} Parsed version, or `null` when invalid.
 */
export const parseSemver = (value) => {
    const match = typeof value === "string" ? SEMVER.exec(value.trim()) : null;

    if (!match) return null;

    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
        prerelease: match[4] ? match[4].split(".") : [],
    };
};

/**
 * Compare two semantic versions (build metadata ignored).
 *
 * @param {string} a - First version.
 * @param {string} b - Second version.
 * @returns {number} Negative, zero or positive, like `Array#sort`.
 * @throws {ToolError} When either version is invalid.
 */
export const compareSemver = (a, b) => {
    const left = parseSemver(a);
    const right = parseSemver(b);

    if (!left || !right)
        throw new ToolError(`Cannot compare "${a}" and "${b}".`);

    for (const key of /** @type {const} */ (["major", "minor", "patch"])) {
        if (left[key] !== right[key]) return left[key] - right[key];
    }

    // A release ranks above any of its pre-releases.
    if (!left.prerelease.length || !right.prerelease.length)
        return right.prerelease.length - left.prerelease.length;

    const length = Math.max(left.prerelease.length, right.prerelease.length);

    for (let index = 0; index < length; index++) {
        const x = left.prerelease[index];
        const y = right.prerelease[index];

        if (x === undefined) return -1;
        if (y === undefined) return 1;
        if (x === y) continue;

        const xNumeric = /^\d+$/.test(x);
        const yNumeric = /^\d+$/.test(y);

        if (xNumeric && yNumeric) return Number(x) - Number(y);
        if (xNumeric) return -1;
        if (yNumeric) return 1;

        return x < y ? -1 : 1;
    }

    return 0;
};

/**
 * Format a duration for humans: `850ms`, `4.2s`, `1m 03s`.
 *
 * @param {number} ms - Duration in milliseconds.
 * @returns {string} Compact duration.
 */
export const formatDuration = (ms) => {
    if (!Number.isFinite(ms) || ms < 0) return "—";
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`;

    const minutes = Math.floor(ms / 60_000);

    return `${minutes}m ${String(Math.round((ms % 60_000) / 1000)).padStart(2, "0")}s`;
};

/**
 * Prefix a count to the singular or plural form of a noun.
 *
 * @param {number} count - Quantity.
 * @param {string} singular - Singular noun.
 * @param {string} [pluralForm] - Plural noun (defaults to `${singular}s`).
 * @returns {string} e.g. `1 file`, `12 files`.
 */
export const plural = (count, singular, pluralForm = `${singular}s`) =>
    `${count} ${count === 1 ? singular : pluralForm}`;

/**
 * Extract a readable message from anything that was thrown.
 *
 * @param {unknown} error - Thrown value.
 * @returns {string} Message.
 */
export const messageOf = (error) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;

    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};
