/**
 * @file Shared, dependency-free helpers for the format-tailwind script:
 * error types, path normalisation, hashing, retries, bounded concurrency,
 * human-friendly formatting, and "did you mean" suggestions.
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/** Raised for invalid invocations. Always maps to exit code 2. */
export class UsageError extends Error {
    /**
     * @param {string} message - Human-readable explanation of the problem.
     * @param {{ hint?: string }} [details] - Optional remediation hint.
     */
    constructor(message, { hint } = {}) {
        super(message);
        this.name = "UsageError";
        this.hint = hint;
    }
}

/** Raised when a tool (Prettier, Biome, the file system) cannot do its job. */
export class ToolError extends Error {
    /**
     * @param {string} message - Human-readable explanation of the failure.
     * @param {{ hint?: string, cause?: unknown, details?: string }} [extra]
     *        Optional remediation hint, underlying cause, and raw output.
     */
    constructor(message, { hint, cause, details } = {}) {
        super(message, { cause });
        this.name = "ToolError";
        this.hint = hint;
        this.details = details;
    }
}

/** Raised (as an abort reason) when the user interrupts the run. */
export class InterruptError extends Error {
    /** @param {string} signal - The signal that triggered the interrupt. */
    constructor(signal) {
        super(`Interrupted by ${signal}.`);
        this.name = "InterruptError";
        this.signal = signal;
    }
}

/**
 * File-system error codes that are worth retrying. On Windows, anti-virus
 * scanners, indexers and editors routinely hold short-lived locks that surface
 * as EBUSY/EPERM/EACCES; on POSIX those two codes are permanent failures.
 */
const TRANSIENT_CODES = new Set(["EBUSY", "EAGAIN", "EMFILE", "ENFILE"]);
const WINDOWS_TRANSIENT_CODES = new Set(["EPERM", "EACCES", "UNKNOWN"]);

/**
 * Decide whether a file-system error is likely to succeed on retry.
 *
 * @param {unknown} error - The error thrown by a file-system call.
 * @returns {boolean} `true` when the operation should be retried.
 */
export const isTransientFsError = (error) => {
    const code = /** @type {NodeJS.ErrnoException} */ (error)?.code;

    if (!code) return false;
    if (TRANSIENT_CODES.has(code)) return true;

    return process.platform === "win32" && WINDOWS_TRANSIENT_CODES.has(code);
};

/**
 * Resolve after `ms` milliseconds, or reject early if `signal` aborts.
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
 * Run an asynchronous operation, retrying transient failures with
 * exponential back-off and jitter.
 *
 * @template T
 * @param {() => Promise<T>} operation - The operation to attempt.
 * @param {object} [options]
 * @param {number} [options.retries=4] - Additional attempts after the first.
 * @param {number} [options.baseDelayMs=40] - Delay before the first retry.
 * @param {number} [options.maxDelayMs=1000] - Upper bound for any delay.
 * @param {(error: unknown) => boolean} [options.shouldRetry] - Retry filter.
 * @param {AbortSignal} [options.signal] - Abort signal; stops retrying.
 * @returns {Promise<T>} The operation's result.
 */
export const withRetry = async (
    operation,
    {
        retries = 4,
        baseDelayMs = 40,
        maxDelayMs = 1000,
        shouldRetry = isTransientFsError,
        signal,
    } = {},
) => {
    for (let attempt = 0; ; attempt++) {
        try {
            return await operation();
        } catch (error) {
            // Give up on permanent errors, exhausted budgets, or aborts.
            if (attempt >= retries || signal?.aborted || !shouldRetry(error))
                throw error;

            // Exponential back-off with up to 50% jitter avoids lock-step
            // retries when many files hit the same transient lock.
            const exponential = Math.min(
                maxDelayMs,
                baseDelayMs * 2 ** attempt,
            );
            const jitter = exponential * 0.5 * Math.random();

            await delay(Math.round(exponential + jitter), signal);
        }
    }
};

/**
 * Process `items` with at most `concurrency` workers in flight. Stops
 * scheduling new items as soon as `signal` aborts or `shouldStop` returns
 * true; items already in flight are allowed to finish.
 *
 * @template T
 * @param {readonly T[]} items - Work items, processed in order.
 * @param {object} options
 * @param {number} options.concurrency - Maximum parallel workers (>= 1).
 * @param {AbortSignal} [options.signal] - Stops scheduling when aborted.
 * @param {() => boolean} [options.shouldStop] - Cooperative stop predicate.
 * @param {(item: T, index: number) => Promise<void>} worker - Item handler.
 * @returns {Promise<{ completed: number }>} How many items were processed.
 */
export const runPool = async (
    items,
    { concurrency, signal, shouldStop = () => false },
    worker,
) => {
    let next = 0;
    let completed = 0;

    // Each lane pulls the next unclaimed index until the queue drains.
    const lane = async () => {
        while (next < items.length && !signal?.aborted && !shouldStop()) {
            const index = next++;

            await worker(/** @type {T} */ (items[index]), index);
            completed++;
        }
    };

    const lanes = Math.max(1, Math.min(concurrency, items.length));

    await Promise.all(Array.from({ length: lanes }, lane));

    return { completed };
};

/**
 * Create a simple counting semaphore. Used to cap concurrent directory reads
 * without holding a slot across recursive calls (which would deadlock).
 *
 * @param {number} limit - Maximum concurrent holders.
 * @returns {<T>(task: () => Promise<T>) => Promise<T>} A limiter function.
 */
export const createLimiter = (limit) => {
    let active = 0;

    /** @type {(() => void)[]} */
    const waiting = [];

    const release = () => {
        active--;
        waiting.shift()?.();
    };

    return async (task) => {
        if (active >= limit)
            await new Promise((resolve) =>
                waiting.push(() => resolve(undefined)),
            );

        active++;

        try {
            return await task();
        } finally {
            release();
        }
    };
};

/**
 * Convert a platform path to forward slashes.
 *
 * @param {string} value - A relative or absolute path.
 * @returns {string} The same path using `/` separators.
 */
export const toPosix = (value) => value.split(path.sep).join("/");

/**
 * Express `target` relative to `root` using forward slashes.
 *
 * @param {string} root - Base directory.
 * @param {string} target - Path to relativise.
 * @returns {string} A POSIX-style relative path (`.` for the root itself).
 */
export const relativePosix = (root, target) =>
    toPosix(path.relative(root, target)) || ".";

/**
 * Determine whether `child` is `parent` or lives underneath it.
 *
 * @param {string} parent - Candidate ancestor directory.
 * @param {string} child - Path to test.
 * @returns {boolean} `true` when `child` is inside `parent`.
 */
export const isInside = (parent, child) => {
    const relative = path.relative(parent, child);

    return (
        relative === "" ||
        (!relative.startsWith(`..${path.sep}`) &&
            relative !== ".." &&
            !path.isAbsolute(relative))
    );
};

/**
 * Hash formatter inputs with SHA-512 and retain 32 bytes for cache keys.
 *
 * @param {string | Uint8Array} value - Content to hash.
 * @returns {string} A 43-character base64url digest.
 */
export const hash = (value) =>
    createHash("sha512")
        .update(value)
        .digest()
        .subarray(0, 32)
        .toString("base64url");

/**
 * Check whether a path exists and is a directory, without throwing.
 *
 * @param {string} target - Path to inspect.
 * @returns {Promise<boolean>} `true` for an existing directory.
 */
export const isDirectory = async (target) => {
    try {
        return (await fs.stat(target)).isDirectory();
    } catch {
        return false;
    }
};

/**
 * Check whether a path exists and is a regular file, without throwing.
 *
 * @param {string} target - Path to inspect.
 * @returns {Promise<boolean>} `true` for an existing file.
 */
export const isFile = async (target) => {
    try {
        return (await fs.stat(target)).isFile();
    } catch {
        return false;
    }
};

/**
 * Write a file atomically: write a sibling temp file, then rename it over
 * the destination so readers never observe a half-written file.
 *
 * @param {string} destination - Final file path.
 * @param {string} contents - UTF-8 contents to write.
 * @returns {Promise<void>}
 */
export const writeFileAtomic = async (destination, contents) => {
    const temporary = `${destination}.${process.pid}.${Date.now()}.tmp`;

    await fs.mkdir(path.dirname(destination), { recursive: true });

    try {
        await withRetry(() =>
            fs.writeFile(temporary, contents, { encoding: "utf8", flag: "wx" }),
        );
        await withRetry(() => fs.rename(temporary, destination));
    } finally {
        // Best-effort clean-up if the rename never happened.
        await fs.rm(temporary, { force: true }).catch(() => undefined);
    }
};

/**
 * Format a duration for humans: `850ms`, `4.2s`, `1m 03s`.
 *
 * @param {number} ms - Duration in milliseconds.
 * @returns {string} Compact duration string.
 */
export const formatDuration = (ms) => {
    if (!Number.isFinite(ms) || ms < 0) return "—";
    if (ms < 1000) return `${Math.round(ms)}ms`;
    if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`;

    const minutes = Math.floor(ms / 60_000);
    const seconds = Math.round((ms % 60_000) / 1000);

    return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
};

const numberFormatter = new Intl.NumberFormat();

/**
 * Format an integer with locale-aware thousands separators.
 *
 * @param {number} value - The number to format.
 * @returns {string} The formatted number.
 */
export const formatCount = (value) => numberFormatter.format(value);

/**
 * Pick the singular or plural form of a noun and prefix the count.
 *
 * @param {number} count - Quantity.
 * @param {string} singular - Singular noun.
 * @param {string} [plural] - Plural noun (defaults to `${singular}s`).
 * @returns {string} e.g. `1 file`, `12 files`.
 */
export const plural = (count, singular, plural = `${singular}s`) =>
    `${formatCount(count)} ${count === 1 ? singular : plural}`;

/**
 * Compute the Levenshtein edit distance between two strings.
 *
 * @param {string} a - First string.
 * @param {string} b - Second string.
 * @returns {number} Minimum number of single-character edits.
 */
export const editDistance = (a, b) => {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;

    // Classic two-row dynamic programming formulation.
    let previous = Array.from({ length: b.length + 1 }, (_, index) => index);

    for (let i = 1; i <= a.length; i++) {
        const current = [i];

        for (let j = 1; j <= b.length; j++) {
            const substitution =
                (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);

            current[j] = Math.min(
                (previous[j] ?? 0) + 1,
                (current[j - 1] ?? 0) + 1,
                substitution,
            );
        }

        previous = current;
    }

    return previous[b.length] ?? 0;
};

/**
 * Suggest the closest candidates for a mistyped value.
 *
 * @param {string} input - What the user typed.
 * @param {readonly string[]} candidates - Valid values.
 * @param {number} [limit=3] - Maximum suggestions to return.
 * @returns {string[]} Closest candidates, best first.
 */
export const suggest = (input, candidates, limit = 3) => {
    const needle = input.toLowerCase();
    const threshold = Math.max(2, Math.floor(needle.length / 3));

    return candidates
        .map((candidate) => {
            const value = candidate.toLowerCase();
            const tail = value.split("/").at(-1) ?? value;

            // Substring hits (e.g. "web" → "apps/web") rank above typos.
            const distance =
                value.includes(needle) || needle.includes(tail)
                    ? 0
                    : Math.min(
                          editDistance(needle, value),
                          editDistance(needle, tail),
                      );

            return { candidate, distance };
        })
        .filter(({ distance }) => distance <= threshold)
        .sort(
            (a, b) =>
                a.distance - b.distance ||
                a.candidate.localeCompare(b.candidate),
        )
        .slice(0, limit)
        .map(({ candidate }) => candidate);
};

/**
 * Extract a readable message from an unknown thrown value.
 *
 * @param {unknown} error - Anything that was thrown.
 * @returns {string} A single-line message.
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
