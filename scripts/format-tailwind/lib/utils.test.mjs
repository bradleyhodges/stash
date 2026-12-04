/**
 * @file Tests for the shared helpers.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import {
    createLimiter,
    editDistance,
    formatDuration,
    hash,
    isInside,
    plural,
    relativePosix,
    runPool,
    suggest,
    withRetry,
    writeFileAtomic,
} from "./utils.mjs";

/**
 * Build an error carrying a Node.js-style `code`.
 *
 * @param {string} code - Error code.
 * @returns {NodeJS.ErrnoException} The error.
 */
const errno = (code) => Object.assign(new Error(code), { code });

it("keys formatter caches with the first 32 bytes of SHA-512", () => {
    const input = "tailwind cache fixture";
    const expected = createHash("sha512")
        .update(input)
        .digest()
        .subarray(0, 32)
        .toString("base64url");
    assert.equal(hash(input), expected);
    assert.equal(hash(Buffer.from(input)), expected);
});

describe("withRetry", () => {
    it("retries transient errors until success", async () => {
        let attempts = 0;
        const result = await withRetry(
            async () => {
                attempts++;

                if (attempts < 3) throw errno("EBUSY");

                return "ok";
            },
            { baseDelayMs: 1 },
        );

        assert.equal(result, "ok");
        assert.equal(attempts, 3);
    });

    it("does not retry permanent errors", async () => {
        let attempts = 0;

        await assert.rejects(
            withRetry(async () => {
                attempts++;
                throw errno("ENOENT");
            }),
            /ENOENT/,
        );
        assert.equal(attempts, 1);
    });

    it("gives up after the retry budget", async () => {
        let attempts = 0;

        await assert.rejects(
            withRetry(
                async () => {
                    attempts++;
                    throw errno("EMFILE");
                },
                { retries: 2, baseDelayMs: 1 },
            ),
        );
        assert.equal(attempts, 3);
    });
});

describe("runPool", () => {
    it("never exceeds the concurrency limit and processes every item", async () => {
        let active = 0;
        let peak = 0;
        const seen = [];

        await runPool(
            [1, 2, 3, 4, 5, 6, 7],
            { concurrency: 3 },
            async (item) => {
                active++;
                peak = Math.max(peak, active);
                await new Promise((resolve) => setTimeout(resolve, 5));
                seen.push(item);
                active--;
            },
        );

        assert.equal(peak, 3);
        assert.deepEqual(seen.sort(), [1, 2, 3, 4, 5, 6, 7]);
    });

    it("stops scheduling once the signal aborts", async () => {
        const controller = new AbortController();
        const seen = [];

        const { completed } = await runPool(
            [1, 2, 3, 4, 5],
            { concurrency: 1, signal: controller.signal },
            async (item) => {
                seen.push(item);
                if (item === 2) controller.abort();
            },
        );

        assert.deepEqual(seen, [1, 2]);
        assert.equal(completed, 2);
    });
});

describe("createLimiter", () => {
    it("caps concurrent tasks", async () => {
        const limit = createLimiter(2);
        let active = 0;
        let peak = 0;

        await Promise.all(
            Array.from({ length: 6 }, () =>
                limit(async () => {
                    active++;
                    peak = Math.max(peak, active);
                    await new Promise((resolve) => setTimeout(resolve, 5));
                    active--;
                }),
            ),
        );

        assert.equal(peak, 2);
    });
});

describe("formatting helpers", () => {
    it("formats durations", () => {
        assert.equal(formatDuration(850), "850ms");
        assert.equal(formatDuration(4200), "4.2s");
        assert.equal(formatDuration(63_000), "1m 03s");
        assert.equal(formatDuration(Number.NaN), "—");
    });

    it("pluralises", () => {
        assert.equal(plural(1, "file"), "1 file");
        assert.equal(plural(2, "file"), "2 files");
    });
});

describe("suggestions", () => {
    it("computes edit distance", () => {
        assert.equal(editDistance("kitten", "sitting"), 3);
        assert.equal(editDistance("", "abc"), 3);
    });

    it("suggests close matches and substrings", () => {
        assert.deepEqual(suggest("pacakges", ["apps", "packages", "workers"]), [
            "packages",
        ]);
        assert.deepEqual(suggest("web", ["apps/web", "apps/docs"]), [
            "apps/web",
        ]);
        assert.deepEqual(suggest("zzzzzz", ["apps", "packages"]), []);
    });
});

describe("paths", () => {
    it("detects containment", () => {
        const root = path.resolve("/repo");

        assert.equal(isInside(root, path.join(root, "a", "b")), true);
        assert.equal(isInside(root, root), true);
        assert.equal(isInside(root, path.resolve("/repository")), false);
        assert.equal(isInside(path.join(root, "a"), root), false);
    });

    it("produces POSIX-style relative paths", () => {
        const root = path.resolve("/repo");

        assert.equal(
            relativePosix(root, path.join(root, "apps", "web")),
            "apps/web",
        );
        assert.equal(relativePosix(root, root), ".");
    });
});

describe("writeFileAtomic", () => {
    /** @type {string[]} */
    const cleanup = [];

    after(async () => {
        for (const directory of cleanup)
            await fs.rm(directory, { recursive: true, force: true });
    });

    it("creates parent directories and replaces existing files", async () => {
        const directory = await fs.mkdtemp(
            path.join(os.tmpdir(), "format-tailwind-utils-"),
        );
        const file = path.join(directory, "nested", "cache.json");

        cleanup.push(directory);

        await writeFileAtomic(file, "one");
        await writeFileAtomic(file, "two");

        assert.equal(await fs.readFile(file, "utf8"), "two");
        assert.deepEqual(await fs.readdir(path.dirname(file)), ["cache.json"]);
    });
});
