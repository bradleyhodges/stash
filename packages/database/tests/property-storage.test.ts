import assert from "node:assert/strict";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { createPropertyStorage } from "../storage/property-covers";

test("private storage rejects traversal, refuses overwrite, and bounds bytes", async () => {
    const root = await mkdtemp(join(tmpdir(), "stash-storage-test-"));
    try {
        const storage = createPropertyStorage(root);
        const key = `${"a".repeat(64)}/12345678-1234-4234-8234-123456789012.webp`;
        await assert.rejects(storage.read("../outside.webp"), /invalid/);
        await assert.rejects(
            storage.write(key, Buffer.alloc(2 * 1024 * 1024 + 1)),
            /large/,
        );
        await storage.write(key, Buffer.from("image"));
        assert.equal((await storage.read(key)).toString(), "image");
        await assert.rejects(storage.write(key, Buffer.from("other")), /exist/);
        assert.equal((await storage.read(key)).toString(), "image");
        if (process.platform !== "win32")
            assert.equal(
                (await stat(join(root, "property-covers", key))).mode & 0o777,
                0o600,
            );
        await storage.remove(key);
        await storage.remove(key);
        await assert.rejects(storage.read(key), { code: "ENOENT" });
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
