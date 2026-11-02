/**
 * @file Tests for the Prettier result cache.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import { createDisabledCache, loadCache } from "./cache.mjs";

/** @type {string} */
let directory;

before(async () => {
    directory = await fs.mkdtemp(
        path.join(os.tmpdir(), "format-tailwind-cache-"),
    );
});

after(async () => {
    await fs.rm(directory, { recursive: true, force: true });
});

describe("loadCache", () => {
    it("round-trips entries through disk", async () => {
        const file = path.join(directory, "roundtrip", "cache.json");
        const first = await loadCache({ file, fingerprint: "v1" });

        assert.equal(first.notice, undefined);

        first.remember("apps/web/a.tsx", "content", "options");
        assert.equal(await first.save(), undefined);

        const second = await loadCache({ file, fingerprint: "v1" });

        assert.equal(
            second.isFresh("apps/web/a.tsx", "content", "options"),
            true,
        );
        assert.equal(
            second.isFresh("apps/web/a.tsx", "edited", "options"),
            false,
        );
        assert.equal(
            second.isFresh("apps/web/a.tsx", "content", "other-options"),
            false,
        );
    });

    it("discards everything when the fingerprint changes", async () => {
        const file = path.join(directory, "fingerprint", "cache.json");
        const first = await loadCache({ file, fingerprint: "v1" });

        first.remember("a.ts", "h", "o");
        await first.save();

        const second = await loadCache({ file, fingerprint: "v2" });

        assert.equal(second.size, 0);
        assert.match(second.notice ?? "", /changed/);
    });

    it("survives a corrupt cache file", async () => {
        const file = path.join(directory, "corrupt.json");

        await fs.writeFile(file, "{ not json");

        const cache = await loadCache({ file, fingerprint: "v1" });

        assert.equal(cache.size, 0);
        assert.match(cache.notice ?? "", /unreadable/);
    });

    it("prunes entries for files that disappeared", async () => {
        const cache = await loadCache({
            file: path.join(directory, "prune.json"),
            fingerprint: "v1",
        });

        cache.remember("apps/web/keep.ts", "h", "o");
        cache.remember("apps/web/gone.ts", "h", "o");
        cache.remember("apps/webby/other.ts", "h", "o");

        const removed = cache.prune("apps/web", new Set(["apps/web/keep.ts"]));

        assert.equal(removed, 1);
        assert.equal(cache.isFresh("apps/web/keep.ts", "h", "o"), true);
        assert.equal(cache.isFresh("apps/webby/other.ts", "h", "o"), true);
    });

    it("forgets entries", async () => {
        const cache = await loadCache({
            file: path.join(directory, "forget.json"),
            fingerprint: "v1",
        });

        cache.remember("a.ts", "h", "o");
        cache.forget("a.ts");

        assert.equal(cache.isFresh("a.ts", "h", "o"), false);
    });
});

describe("createDisabledCache", () => {
    it("never reports a file as fresh", async () => {
        const cache = createDisabledCache();

        cache.remember("a.ts", "h", "o");

        assert.equal(cache.isFresh("a.ts", "h", "o"), false);
        assert.equal(await cache.save(), undefined);
    });
});
