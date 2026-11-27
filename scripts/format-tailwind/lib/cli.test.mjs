/**
 * @file Tests for command-line parsing.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normaliseSelector, parseCliArguments } from "./cli.mjs";
import { UsageError } from "./utils.mjs";

describe("parseCliArguments", () => {
    it("applies defaults", () => {
        const options = parseCliArguments([]);

        assert.deepEqual(options.selectors, []);
        assert.deepEqual(options.filePaths, []);
        assert.equal(options.check, false);
        assert.equal(options.prettier, true);
        assert.equal(options.biome, true);
        assert.equal(options.cache, true);
        assert.equal(options.concurrency, 8);
    });

    it("accepts positional scopes, aliases, and comma lists", () => {
        const options = parseCliArguments(["apps", "worker", "pkg,apps"]);

        assert.deepEqual(options.selectors, ["apps", "workers", "packages"]);
    });

    it("accepts --scope in both styles", () => {
        const options = parseCliArguments([
            "--scope",
            "apps",
            "-s",
            "workers,packages",
        ]);

        assert.deepEqual(options.selectors, ["apps", "workers", "packages"]);
    });

    it("preserves explicit file paths without treating commas as separators", () => {
        const options = parseCliArguments([
            "--files",
            "apps/web/page.tsx",
            "packages/example,legacy/index.ts",
        ]);

        assert.deepEqual(options.selectors, []);
        assert.deepEqual(options.filePaths, [
            "apps/web/page.tsx",
            "packages/example,legacy/index.ts",
        ]);
    });

    it("rejects an unknown --scope with a suggestion", () => {
        assert.throws(
            () => parseCliArguments(["--scope", "wrkers"]),
            (error) =>
                error instanceof UsageError &&
                /Unknown scope/.test(error.message) &&
                /workers/.test(error.hint ?? ""),
        );
    });

    it("suggests the closest flag for a typo", () => {
        assert.throws(
            () => parseCliArguments(["--chek"]),
            (error) =>
                error instanceof UsageError && /--check/.test(error.hint ?? ""),
        );
    });

    it("treats flags after a leading -- as flags (pnpm forwarding)", () => {
        const options = parseCliArguments(["--", "--check", "apps"]);

        assert.equal(options.check, true);
        assert.deepEqual(options.selectors, ["apps"]);
    });

    it("supports negated phase flags", () => {
        const options = parseCliArguments(["--no-biome", "--no-cache"]);

        assert.equal(options.biome, false);
        assert.equal(options.cache, false);
    });

    it("validates --concurrency", () => {
        assert.equal(parseCliArguments(["-j", "3"]).concurrency, 3);
        assert.throws(() => parseCliArguments(["-j", "0"]), UsageError);
        assert.throws(() => parseCliArguments(["-j", "2.5"]), UsageError);
        assert.throws(() => parseCliArguments(["-j", "65"]), UsageError);
    });

    it("rejects contradictory options", () => {
        assert.throws(() => parseCliArguments(["-q", "-v"]), UsageError);
        assert.throws(() => parseCliArguments(["--files"]), UsageError);
        assert.throws(
            () =>
                parseCliArguments([
                    "--files",
                    "--scope",
                    "apps",
                    "apps/web/page.tsx",
                ]),
            UsageError,
        );
        assert.throws(
            () => parseCliArguments(["--no-prettier", "--no-biome"]),
            UsageError,
        );
    });

    it("lets --help and --list bypass validation", () => {
        assert.equal(parseCliArguments(["--help", "-q", "-v"]).help, true);
        assert.equal(
            parseCliArguments(["--list", "--no-prettier", "--no-biome"]).list,
            true,
        );
    });
});

describe("normaliseSelector", () => {
    it("normalises separators, prefixes, and trailing slashes", () => {
        assert.equal(normaliseSelector(".\\apps\\web\\"), "apps/web");
        assert.equal(
            normaliseSelector("./packages/email/templates/"),
            "packages/email/templates",
        );
    });

    it("matches scopes and aliases case-insensitively", () => {
        assert.equal(normaliseSelector("APPS"), "apps");
        assert.equal(normaliseSelector("Worker"), "workers");
        assert.equal(normaliseSelector("ALL"), "all");
    });
});
