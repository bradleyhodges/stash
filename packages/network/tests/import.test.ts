import assert from "node:assert/strict";
import { test } from "node:test";

test("import and shutdown do not require configuration until the first request", async () => {
    delete process.env.STASH_ENCRYPTION_KEY;
    delete process.env.DATABASE_URL;
    const { closeConfiguredNetwork } = await import("../index");
    await closeConfiguredNetwork();
    assert.equal(process.env.STASH_ENCRYPTION_KEY, undefined);
});
