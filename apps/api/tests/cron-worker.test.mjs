import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = await readFile(
    new URL("../scripts/cron-worker.mjs", import.meta.url),
    "utf8",
);
// Evaluate the origin policy without starting timers or loading local credentials.
const policy = source.slice(
    source.indexOf("function isLocalHostname"),
    source.indexOf("function requestCron"),
);
const originFor = (env) =>
    runInNewContext(`${policy}\nlocalOrigin()`, { process: { env }, URL });

test("cron origin rejects malformed configuration with an actionable error", () => {
    for (const env of [{ CRON_ORIGIN: "not a URL" }, { PORT: "invalid" }]) {
        assert.throws(
            () => originFor(env),
            /CRON_ORIGIN must be a valid absolute URL/,
        );
    }
});

test("cron origin preserves local HTTP and remote HTTPS policy", () => {
    assert.equal(originFor({}).href, "http://127.0.0.1:3000/");
    assert.equal(
        originFor({ CRON_ORIGIN: "http://localhost:3100" }).port,
        "3100",
    );
    assert.equal(
        originFor({ CRON_ORIGIN: "https://api.example.com" }).hostname,
        "api.example.com",
    );
    for (const origin of [
        "http://api.example.com",
        "https://user:secret@example.com",
        "file:///tmp/cron",
    ]) {
        assert.throws(
            () => originFor({ CRON_ORIGIN: origin }),
            /must be HTTPS/,
        );
    }
});
