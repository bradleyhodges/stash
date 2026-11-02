/**
 * @file Tests for the per-file Prettier pipeline. A fake engine stands in
 * for Prettier so the behaviour around caching, conflicts, encodings, and
 * layout ownership is tested deterministically and quickly.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { loadCache } from "./cache.mjs";
import {
    describeFormatError,
    differsOnlyInWhitespace,
    formatFile,
    shortenPaths,
} from "./prettier.mjs";

/** @type {string} */
let root;

/** A minimal target record for the fixture. */
const target = () => ({
    id: "apps/web",
    scope: "apps",
    name: "web",
    directory: path.join(root, "apps", "web"),
    relative: "apps/web",
    scopeDirectory: path.join(root, "apps"),
    present: true,
    discovered: false,
    stylesheet: undefined,
    problem: undefined,
});

/**
 * Build a fake engine whose `format` applies `transform`.
 *
 * @param {(source: string) => string | Promise<string>} transform - Formatter.
 * @returns {import("./prettier.mjs").PrettierEngine} The engine.
 */
const fakeEngine = (transform) => ({
    version: "test",
    fingerprint: "test",
    resolveOptions: async () => ({ options: {}, optionsHash: "options" }),
    probe: async () => ({ canonicalInactive: false }),
    format: async (source) => transform(source),
});

/**
 * Write a fixture file and return its absolute path.
 *
 * @param {string} name - File name inside apps/web.
 * @param {string | Uint8Array} contents - Contents.
 * @returns {Promise<string>} Absolute path.
 */
const fixture = async (name, contents) => {
    const file = path.join(root, "apps", "web", name);

    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, contents);

    return file;
};

before(async () => {
    root = await fs.mkdtemp(
        path.join(os.tmpdir(), "format-tailwind-prettier-"),
    );
});

after(async () => {
    await fs.rm(root, { recursive: true, force: true });
});

describe("differsOnlyInWhitespace", () => {
    it("ignores layout-only differences", () => {
        assert.equal(
            differsOnlyInWhitespace("a {\n  b: c;\n}", "a{b:c;}"),
            true,
        );
        assert.equal(differsOnlyInWhitespace("", "  \n"), true);
    });

    it("detects content differences such as class order", () => {
        assert.equal(
            differsOnlyInWhitespace('"p-4 flex"', '"flex p-4"'),
            false,
        );
        assert.equal(differsOnlyInWhitespace("a", "ab"), false);
    });
});

describe("describeFormatError", () => {
    it("extracts the message and location from a syntax error", () => {
        const error = Object.assign(
            new SyntaxError(
                "';' expected. (3:7)\n> 3 | let x =\n    |       ^",
            ),
            {
                loc: { start: { line: 3, column: 7 } },
            },
        );
        const failure = describeFormatError("apps/web/a.ts", error);

        assert.equal(failure.message, "';' expected.");
        assert.equal(failure.line, 3);
        assert.equal(failure.column, 7);
        assert.match(failure.frame ?? "", /let x/);
    });
});

describe("shortenPaths", () => {
    it("expresses repository paths relative to the root", () => {
        const repository = path.resolve("/work/stash");
        const message = `Can't resolve 'x' in '${path.join(repository, "packages", "styles")}'`;

        assert.equal(
            shortenPaths(message, repository).replaceAll("\\", "/"),
            "Can't resolve 'x' in 'packages/styles'",
        );
    });
});

describe("formatFile", () => {
    it("writes changed files and caches the result", async () => {
        const file = await fixture("changed.ts", 'cn("p-4 flex")\n');
        const cache = await loadCache({
            file: path.join(root, "c1.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine(() => 'cn("flex p-4");\n');
        const input = {
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        };

        assert.equal((await formatFile(input)).outcome, "changed");
        assert.equal(await fs.readFile(file, "utf8"), 'cn("flex p-4");\n');
        assert.equal((await formatFile(input)).outcome, "cached");
    });

    it("leaves files alone in check mode", async () => {
        const file = await fixture("check.ts", "before\n");
        const cache = await loadCache({
            file: path.join(root, "c2.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine(() => "after\n");

        const { outcome } = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: true,
        });

        assert.equal(outcome, "changed");
        assert.equal(await fs.readFile(file, "utf8"), "before\n");
    });

    it("skips layout-only changes when Biome owns layout", async () => {
        const file = await fixture("layout.css", "a { b: c; }\n");
        const cache = await loadCache({
            file: path.join(root, "c3.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine(() => "a {\n    b: c;\n}\n");

        const owned = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
            layoutOwnedElsewhere: true,
        });

        assert.equal(owned.outcome, "unchanged");
        assert.equal(await fs.readFile(file, "utf8"), "a { b: c; }\n");

        // Without Biome downstream, Prettier's layout is applied as usual.
        const standalone = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        });

        assert.equal(standalone.outcome, "changed");
    });

    it("reports syntax errors without throwing", async () => {
        const file = await fixture("broken.ts", "let =\n");
        const cache = await loadCache({
            file: path.join(root, "c4.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine(() => {
            throw Object.assign(new SyntaxError("Unexpected token (1:5)"), {
                loc: { start: { line: 1, column: 5 } },
            });
        });

        const result = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        });

        assert.equal(result.outcome, "failed");
        assert.equal(result.failure?.message, "Unexpected token");
        assert.equal(result.failure?.file, "apps/web/broken.ts");
    });

    it("refuses to decode files that are not UTF-8", async () => {
        const file = await fixture(
            "latin1.ts",
            Uint8Array.from([0x63, 0x61, 0x66, 0xe9, 0x0a]),
        );
        const cache = await loadCache({
            file: path.join(root, "c5.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine(() => "should not be called");

        const result = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        });

        assert.equal(result.outcome, "skipped");
        assert.match(result.reason ?? "", /UTF-8/);
    });

    it("does not overwrite a file edited while it was being formatted", async () => {
        const file = await fixture("conflict.ts", "original\n");
        const cache = await loadCache({
            file: path.join(root, "c6.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine(async () => {
            // Simulate an editor saving the file mid-format.
            await new Promise((resolve) => setTimeout(resolve, 20));
            await fs.writeFile(file, "edited by a human\n");

            return "formatted\n";
        });

        const result = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        });

        assert.equal(result.outcome, "conflict");
        assert.equal(await fs.readFile(file, "utf8"), "edited by a human\n");
    });

    it("treats a file deleted mid-run as vanished", async () => {
        const cache = await loadCache({
            file: path.join(root, "c7.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine((source) => source);
        const file = path.join(root, "apps", "web", "never-existed.ts");

        const result = await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        });

        assert.equal(result.outcome, "vanished");
    });

    it("preserves a byte-order mark", async () => {
        const file = await fixture("bom.ts", "﻿const a=1\n");
        const cache = await loadCache({
            file: path.join(root, "c8.json"),
            fingerprint: "f",
        });
        const engine = fakeEngine((source) => source.replace("a=1", "a = 1;"));

        await formatFile({
            engine,
            cache,
            root,
            file,
            target: target(),
            check: false,
        });

        assert.equal(await fs.readFile(file, "utf8"), "﻿const a = 1;\n");
    });
});
