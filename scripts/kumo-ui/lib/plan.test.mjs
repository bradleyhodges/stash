/**
 * @file Tests for the reconciliation planner, using an in-memory local copy,
 * an identity normaliser and the real git merge engine.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { createMergeEngine, hasConflictMarkers } from "./merge.mjs";
import { createPlan, deriveTracking, unitOf } from "./plan.mjs";

/**
 * Build a snapshot.
 *
 * @param {string} version - Version.
 * @param {Record<string, string>} files - Files.
 * @returns {import("./upstream.mjs").Snapshot}
 */
const snapshot = (version, files) => ({
    version,
    tag: `@cloudflare/kumo@${version}`,
    commit: "0".repeat(40),
    files: new Map(Object.entries(files)),
    source: "cache",
});

/**
 * In-memory local adapter.
 *
 * @param {Record<string, string>} files - Local files.
 * @returns {import("./plan.mjs").LocalAdapter}
 */
const memory = (files) => ({
    read: async (relative) =>
        Object.hasOwn(files, relative)
            ? {
                  text: /** @type {string} */ (files[relative]),
                  eol: "lf",
                  bom: false,
              }
            : null,
    hasDirectory: async (relative) =>
        Object.keys(files).some((file) => file.startsWith(`${relative}/`)),
});

const OPTIONS = {
    conflicts: /** @type {const} */ ("markers"),
    preferUpstream: [],
    preferLocal: [],
    add: [],
    addNew: false,
    concurrency: 4,
};

describe("unitOf", () => {
    it("groups component folders, flat roots and root files", () => {
        assert.deepEqual(unitOf("components/badge/badge.tsx"), {
            path: "components/badge",
            directory: true,
        });
        assert.deepEqual(unitOf("utils/cn.ts"), {
            path: "utils",
            directory: true,
        });
        assert.deepEqual(unitOf("index.ts"), {
            path: "index.ts",
            directory: false,
        });
    });
});

describe("deriveTracking", () => {
    it("tracks present files and ignores deleted ones, whole components as globs", async () => {
        const base = snapshot("1.0.0", {
            "index.ts": "x",
            "components/a/a.tsx": "a",
            "components/a/index.ts": "a",
            "components/b/b.tsx": "b",
            "components/b/extra.tsx": "b",
        });
        const local = memory({
            "components/a/a.tsx": "a",
            "components/a/index.ts": "a",
            "components/b/b.tsx": "b",
        });
        const result = await deriveTracking({
            base,
            isIgnored: () => false,
            local,
        });

        assert.deepEqual(Object.keys(result.files).sort(), [
            "components/a/a.tsx",
            "components/a/index.ts",
            "components/b/b.tsx",
        ]);
        assert.deepEqual(result.ignore.sort(), [
            "components/b/extra.tsx",
            "index.ts",
        ]);
    });
});

describe("createPlan", () => {
    /** @type {string} */
    let workRoot;
    /** @type {Awaited<ReturnType<typeof createMergeEngine>>} */
    let engine;

    before(async () => {
        workRoot = await fs.mkdtemp(path.join(os.tmpdir(), "kumo-plan-test-"));
        engine = await createMergeEngine({ workRoot });
    });

    after(() => fs.rm(workRoot, { recursive: true, force: true }));

    /**
     * Run the planner with sensible defaults.
     *
     * @param {object} input
     * @param {Record<string, string>} input.base - Base snapshot files.
     * @param {Record<string, string>} input.next - Target snapshot files.
     * @param {Record<string, string>} input.local - Local files.
     * @param {string[]} [input.ignore] - Ignore list.
     * @param {Partial<typeof OPTIONS>} [input.options] - Overrides.
     * @param {Record<string, import("./manifest.mjs").FileRecord>} [input.tracked]
     */
    const plan = ({ base, next, local, ignore = [], options = {}, tracked }) =>
        createPlan({
            tracked:
                tracked ??
                Object.fromEntries(
                    Object.keys(base)
                        .filter((file) => Object.hasOwn(local, file))
                        .map((file) => [file, { base: "1.0.0" }]),
                ),
            ignore,
            target: snapshot("2.0.0", next),
            snapshots: new Map([["1.0.0", snapshot("1.0.0", base)]]),
            local: memory(local),
            normalise: async (_relative, text) => text,
            merge: engine.merge,
            options: { ...OPTIONS, ...options },
        });

    const statusOf = (
        /** @type {Awaited<ReturnType<typeof plan>>} */ result,
        /** @type {string} */ file,
    ) => result.entries.find((entry) => entry.path === file)?.status;

    it("fast-forwards pristine files and leaves unchanged ones alone", async () => {
        const result = await plan({
            base: { "utils/a.ts": "a\n", "utils/b.ts": "b\n" },
            next: { "utils/a.ts": "a2\n", "utils/b.ts": "b\n" },
            local: { "utils/a.ts": "a\n", "utils/b.ts": "b\n" },
        });

        assert.equal(statusOf(result, "utils/a.ts"), "updated");
        assert.equal(
            result.entries.find((entry) => entry.path === "utils/a.ts")?.write,
            "a2\n",
        );
        assert.equal(statusOf(result, "utils/b.ts"), "unchanged");
    });

    it("merges independent local and upstream changes", async () => {
        const result = await plan({
            base: { "utils/a.ts": "1\n2\n3\n4\n5\n" },
            next: { "utils/a.ts": "1\n2\n3\n4\nFIVE\n" },
            local: { "utils/a.ts": "ONE\n2\n3\n4\n5\n" },
        });
        const entry = result.entries[0];

        assert.equal(entry?.status, "merged");
        assert.equal(entry?.write, "ONE\n2\n3\n4\nFIVE\n");
        assert.deepEqual(entry?.record, { base: "2.0.0" });
    });

    it("writes markers and advances the base in markers mode", async () => {
        const result = await plan({
            base: { "utils/a.ts": "x(0);\n" },
            next: { "utils/a.ts": "x(2);\n" },
            local: { "utils/a.ts": "x(1);\n" },
        });
        const entry = result.entries[0];

        assert.equal(entry?.status, "conflict");
        assert.equal(hasConflictMarkers(entry?.write ?? ""), true);
        assert.deepEqual(entry?.record, { base: "2.0.0", conflict: true });
    });

    it("keeps the old base (so nothing is lost) in keep mode", async () => {
        const result = await plan({
            base: { "utils/a.ts": "x(0);\n" },
            next: { "utils/a.ts": "x(2);\n" },
            local: { "utils/a.ts": "x(1);\n" },
            options: { conflicts: "keep" },
        });
        const entry = result.entries[0];

        assert.equal(entry?.status, "conflict");
        assert.equal(entry?.write, undefined);
        assert.deepEqual(entry?.record, { base: "1.0.0" });
    });

    it("honours --prefer-upstream per path", async () => {
        const result = await plan({
            base: { "styles/a.css": "a { color: red; }\n" },
            next: { "styles/a.css": "a { color: blue; }\n" },
            local: { "styles/a.css": "a { color: green; }\n" },
            options: { preferUpstream: ["**/*.css"] },
        });

        assert.equal(result.entries[0]?.write, "a { color: blue; }\n");
    });

    it("never re-creates files deleted locally and records them as ignored", async () => {
        const result = await plan({
            base: {
                "components/x/x.tsx": "x\n",
                "components/x/index.ts": "i\n",
                "components/y/y.tsx": "y\n",
            },
            next: {
                "components/x/x.tsx": "x2\n",
                "components/x/index.ts": "i\n",
                "components/y/y.tsx": "y2\n",
            },
            local: { "components/y/y.tsx": "y\n" },
            tracked: {
                "components/x/x.tsx": { base: "1.0.0" },
                "components/x/index.ts": { base: "1.0.0" },
                "components/y/y.tsx": { base: "1.0.0" },
            },
        });

        assert.equal(statusOf(result, "components/x/x.tsx"), "deleted-locally");
        assert.equal(
            result.entries.some(
                (entry) =>
                    entry.write !== undefined &&
                    entry.path.startsWith("components/x/"),
            ),
            false,
        );
        assert.deepEqual(result.ignore, ["components/x/**"]);
    });

    it("adds new upstream files only for installed components unless asked", async () => {
        const next = {
            "components/a/a.tsx": "a\n",
            "components/a/new.tsx": "n\n",
            "components/z/z.tsx": "z\n",
        };
        const base = { "components/a/a.tsx": "a\n" };
        const local = { "components/a/a.tsx": "a\n" };
        const defaults = await plan({ base, next, local });

        assert.equal(statusOf(defaults, "components/a/new.tsx"), "added");
        assert.deepEqual(defaults.available, ["components/z/z.tsx"]);

        const requested = await plan({
            base,
            next,
            local,
            options: { add: ["components/z/**"] },
        });

        assert.equal(statusOf(requested, "components/z/z.tsx"), "added");
    });

    it("re-installs an ignored component on --add and drops the ignore entry", async () => {
        const result = await plan({
            base: { "components/a/a.tsx": "a\n" },
            next: { "components/a/a.tsx": "a\n", "components/z/z.tsx": "z\n" },
            local: { "components/a/a.tsx": "a\n" },
            ignore: ["components/z/**"],
            options: { add: ["components/z/**"] },
        });

        assert.equal(statusOf(result, "components/z/z.tsx"), "added");
        assert.deepEqual(result.ignore, []);
    });

    it("deletes pristine files removed upstream but keeps customised ones", async () => {
        const result = await plan({
            base: { "utils/a.ts": "a\n", "utils/b.ts": "b\n" },
            next: {},
            local: { "utils/a.ts": "a\n", "utils/b.ts": "mine\n" },
        });

        assert.equal(
            result.entries.find((entry) => entry.path === "utils/a.ts")?.remove,
            true,
        );
        assert.equal(statusOf(result, "utils/b.ts"), "kept-removed");
        assert.equal(
            result.entries.find((entry) => entry.path === "utils/b.ts")?.record,
            null,
        );
    });

    it("adopts an identical same-named local file and merges a different one", async () => {
        const result = await plan({
            base: { "utils/keep.ts": "k\n" },
            next: {
                "utils/keep.ts": "k\n",
                "utils/same.ts": "s\n",
                "utils/diff.ts": "upstream\n",
            },
            local: {
                "utils/keep.ts": "k\n",
                "utils/same.ts": "s\n",
                "utils/diff.ts": "mine\n",
            },
        });

        assert.equal(statusOf(result, "utils/same.ts"), "adopted");
        assert.equal(
            result.entries.find((entry) => entry.path === "utils/diff.ts")
                ?.conflict?.kind,
            "add-add",
        );
    });

    it("refuses to merge into files that still contain markers", async () => {
        await assert.rejects(
            plan({
                base: { "utils/a.ts": "a\n" },
                next: { "utils/a.ts": "b\n" },
                local: {
                    "utils/a.ts": "<<<<<<< local\nx\n=======\ny\n>>>>>>> up\n",
                },
            }),
            /conflict markers/,
        );
    });

    it("preserves CRLF line endings of local files", async () => {
        const result = await createPlan({
            tracked: { "utils/a.ts": { base: "1.0.0" } },
            ignore: [],
            target: snapshot("2.0.0", { "utils/a.ts": "a2\n" }),
            snapshots: new Map([
                ["1.0.0", snapshot("1.0.0", { "utils/a.ts": "a\n" })],
            ]),
            local: {
                read: async () => ({ text: "a\n", eol: "crlf", bom: false }),
                hasDirectory: async () => true,
            },
            normalise: async (_relative, text) => text,
            merge: engine.merge,
            options: OPTIONS,
        });

        assert.equal(result.entries[0]?.write, "a2\r\n");
    });
});
