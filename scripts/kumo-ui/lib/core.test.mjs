/**
 * @file Tests for the CLI parser, manifest handling, transactional apply and
 * shared utilities.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { applyTransaction } from "./apply.mjs";
import { parseArguments } from "./cli.mjs";
import {
    EXCLUDE_DESCRIPTION,
    EXCLUDED_FILE_PATTERNS,
    INCLUDE_ROOT_FILES,
    INCLUDE_ROOTS,
    UPSTREAM_SOURCE_PATH,
} from "./config.mjs";
import { readManifest, serialiseManifest } from "./manifest.mjs";
import { isMirrored, loadSnapshot } from "./upstream.mjs";
import {
    compareSemver,
    createMatcher,
    decodeText,
    encodeText,
    mapPool,
    resolveInside,
    runProcess,
    UsageError,
    withRetry,
} from "./utils.mjs";

/** @type {string} */
let scratch;

before(async () => {
    scratch = await fs.mkdtemp(path.join(os.tmpdir(), "kumo-core-test-"));
});

after(() => fs.rm(scratch, { recursive: true, force: true }));

it("upgrades a verified legacy snapshot offline and refuses a mismatched current digest", async () => {
    const directory = path.join(scratch, "snapshots");
    await fs.mkdir(directory);
    const file = path.join(directory, "2.17.0.json");
    const filters = JSON.stringify({
        source: UPSTREAM_SOURCE_PATH,
        roots: INCLUDE_ROOTS,
        files: INCLUDE_ROOT_FILES,
        exclude: EXCLUDE_DESCRIPTION,
        patterns: EXCLUDED_FILE_PATTERNS.map(String),
    });
    const files = { "components/example.tsx": "export const value = 1;\n" };
    const input = JSON.stringify(Object.entries(files));
    const legacy = {
        schema: 1,
        filters: createHash("sha256")
            .update(filters)
            .digest("hex")
            .slice(0, 16),
        version: "2.17.0",
        commit: "a".repeat(40),
        fetchedAt: "2026-12-01T00:00:00.000Z",
        integrity: createHash("sha256").update(input).digest("hex"),
        files,
    };
    await fs.writeFile(file, JSON.stringify(legacy));
    const options = {
        version: legacy.version,
        cacheDirectory: scratch,
        workRoot: scratch,
        useCache: true,
        offline: true,
    };
    const snapshot = await loadSnapshot(options);
    assert.equal(snapshot.source, "cache");
    assert.deepEqual(Object.fromEntries(snapshot.files), files);

    const current = JSON.parse(await fs.readFile(file, "utf8"));
    assert.deepEqual(current, {
        ...legacy,
        schema: 2,
        filters: createHash("sha512").update(filters).digest("hex"),
        integrity: createHash("sha512").update(input).digest("hex"),
    });
    assert.deepEqual(await loadSnapshot(options), snapshot);
    await fs.writeFile(
        file,
        JSON.stringify({ ...current, integrity: legacy.integrity }),
    );
    await assert.rejects(loadSnapshot(options), /No cached snapshot/);
});

it("settles a process timeout even when graceful termination does not stop the child", async () => {
    const child =
        "process.on('SIGTERM', () => {}); setTimeout(() => {}, 4500);";
    const started = performance.now();
    const result = await runProcess(process.execPath, ["-e", child], {
        timeoutMs: 200,
    });
    assert.equal(result.timedOut, true);
    assert.ok(performance.now() - started < 4000);
});

describe("parseArguments", () => {
    it("parses values in both forms and repeatable globs", () => {
        const options = parseArguments([
            "--version=2.17.0",
            "--prefer-local",
            "components/**",
            "--add",
            "x/**",
            "-j",
            "4",
        ]);

        assert.equal(options.version, "2.17.0");
        assert.deepEqual(options.preferLocal, ["components/**"]);
        assert.deepEqual(options.add, ["x/**"]);
        assert.equal(options.concurrency, 4);
    });

    it("keeps the legacy flags working", () => {
        const options = parseArguments([
            "--skip-conflicts",
            "--force-css",
            "--",
            "--dry-run",
        ]);

        assert.equal(options.conflicts, "keep");
        assert.deepEqual(options.preferUpstream, ["**/*.css"]);
        assert.equal(options.dryRun, true);
    });

    it("rejects unknown flags, bad modes and unsafe globs", () => {
        assert.throws(() => parseArguments(["--nope"]), UsageError);
        assert.throws(
            () => parseArguments(["--conflicts", "maybe"]),
            UsageError,
        );
        assert.throws(
            () => parseArguments(["--add", "../escape/**"]),
            UsageError,
        );
        assert.throws(
            () => parseArguments(["--version", "--upload-pack=evil"]),
            UsageError,
        );
        assert.throws(() => parseArguments(["--base", "latest"]), UsageError);
    });
});

describe("manifest", () => {
    it("migrates a v1 manifest", async () => {
        const file = path.join(scratch, "v1.json");

        await fs.writeFile(
            file,
            JSON.stringify({
                package: "@cloudflare/kumo",
                version: "2.2.1",
                tag: "t",
                commit: "c",
            }),
        );

        const manifest = await readManifest(file);

        assert.equal(manifest?.legacy, true);
        assert.equal(manifest?.version, "2.2.1");
        assert.deepEqual(manifest?.files, {});
    });

    it("round-trips v2 deterministically", async () => {
        const file = path.join(scratch, "v2.json");
        const text = serialiseManifest({
            version: "2.17.0",
            tag: "t",
            commit: "c",
            ignore: ["z/**", "a.ts", "a.ts"],
            files: {
                "b.ts": { base: "2.17.0" },
                "a.ts": { base: "2.2.1", conflict: true },
            },
        });

        await fs.writeFile(file, text);

        const manifest = await readManifest(file);

        assert.deepEqual(Object.keys(manifest?.files ?? {}), ["a.ts", "b.ts"]);
        assert.deepEqual(manifest?.ignore, ["a.ts", "z/**"]);
        assert.equal(manifest?.files["a.ts"]?.conflict, true);
    });

    it("rejects path traversal in tracked files", async () => {
        const file = path.join(scratch, "bad.json");

        await fs.writeFile(
            file,
            JSON.stringify({
                schemaVersion: 2,
                version: "1.0.0",
                files: { "../../etc/passwd": { base: "1.0.0" } },
            }),
        );
        await assert.rejects(readManifest(file), /invalid entry/);
    });
});

describe("applyTransaction", () => {
    it("writes and deletes atomically", async () => {
        const directory = path.join(scratch, "apply-ok");

        await fs.mkdir(directory, { recursive: true });
        await fs.writeFile(path.join(directory, "gone.ts"), "x");

        await applyTransaction({
            directory,
            backupRoot: path.join(scratch, "backups-ok"),
            changes: [
                { path: "nested/new.ts", content: "new" },
                { path: "gone.ts", content: null },
            ],
        });

        assert.equal(
            await fs.readFile(path.join(directory, "nested/new.ts"), "utf8"),
            "new",
        );
        await assert.rejects(fs.access(path.join(directory, "gone.ts")));
    });

    it("rolls everything back when a later change fails", async () => {
        const directory = path.join(scratch, "apply-fail");

        await fs.mkdir(path.join(directory, "blocker"), { recursive: true });
        await fs.writeFile(path.join(directory, "a.ts"), "original");

        await assert.rejects(
            applyTransaction({
                directory,
                backupRoot: path.join(scratch, "backups-fail"),
                changes: [
                    { path: "a.ts", content: "changed" },
                    { path: "created.ts", content: "created" },
                    // Writing a file over a directory fails.
                    { path: "blocker", content: "boom" },
                ],
            }),
        );

        assert.equal(
            await fs.readFile(path.join(directory, "a.ts"), "utf8"),
            "original",
        );
        await assert.rejects(fs.access(path.join(directory, "created.ts")));
    });
});

describe("utilities", () => {
    it("matches globs like the manifest expects", () => {
        const matches = createMatcher([
            "components/combobox/**",
            "**/*.css",
            "index.ts",
            "utils/{a,b}.ts",
        ]);

        assert.equal(matches("components/combobox/deep/file.tsx"), true);
        assert.equal(matches("components/combobox-two/file.tsx"), false);
        assert.equal(matches("styles/kumo.css"), true);
        assert.equal(matches("kumo.css"), true);
        assert.equal(matches("index.ts"), true);
        assert.equal(matches("utils/b.ts"), true);
        assert.equal(matches("utils/c.ts"), false);
    });

    it("orders semantic versions", () => {
        assert.ok(compareSemver("2.10.0", "2.9.9") > 0);
        assert.ok(compareSemver("2.0.0-beta.2", "2.0.0") < 0);
        assert.ok(compareSemver("2.0.0-beta.10", "2.0.0-beta.2") > 0);
        assert.equal(compareSemver("1.2.3", "1.2.3"), 0);
    });

    it("round-trips line endings and BOMs", () => {
        const decoded = decodeText("\uFEFFa\r\nb\r\n");

        assert.deepEqual(decoded, { text: "a\nb\n", eol: "crlf", bom: true });
        assert.equal(encodeText(decoded.text, decoded), "\uFEFFa\r\nb\r\n");
    });

    it("refuses paths that escape the target", () => {
        for (const bad of [
            "../x",
            "/etc/passwd",
            "a/../../b",
            "C:/x",
            "a\\b",
            "",
        ])
            assert.throws(() => resolveInside(scratch, bad));
    });

    it("retries transient failures and preserves order in mapPool", async () => {
        let calls = 0;
        const value = await withRetry(
            async () => {
                calls++;
                if (calls < 3)
                    throw Object.assign(new Error("busy"), { code: "EBUSY" });
                return "ok";
            },
            { baseDelayMs: 1 },
        );

        assert.equal(value, "ok");
        assert.deepEqual(
            await mapPool([3, 1, 2], 2, async (n) => n * 2),
            [6, 2, 4],
        );
    });

    it("mirrors source but not tests, fixtures or screenshots", () => {
        assert.equal(isMirrored("components/badge/badge.tsx"), true);
        assert.equal(isMirrored("index.ts"), true);
        assert.equal(isMirrored("components/badge/badge.test.tsx"), false);
        assert.equal(
            isMirrored("components/x/__screenshots__/a.test.tsx/shot.png"),
            false,
        );
        assert.equal(isMirrored("catalog/thing.ts"), false);
    });
});
