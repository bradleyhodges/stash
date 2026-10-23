import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { connectionSettings } from "../connection-settings";

const base = { DATABASE_URL: "postgresql://localhost/stash" };
test("Docker connection files supply credentials without exposing them in errors", () => {
    const directory = mkdtempSync(join(tmpdir(), "stash-database-settings-"));
    try {
        const file = join(directory, "url");
        const url = "postgresql://runtime:test-password@postgres/stash";
        writeFileSync(file, `${url}\n`);
        assert.equal(
            connectionSettings({ STASH_DATABASE_URL_FILE: file }).url,
            url,
        );
        assert.equal(
            connectionSettings({ ...base, STASH_DATABASE_URL_FILE: file }).url,
            base.DATABASE_URL,
        );
        assert.throws(
            () =>
                connectionSettings({
                    STASH_DATABASE_URL_FILE: join(directory, "missing"),
                }),
            /connection file could not be read/,
        );
        writeFileSync(file, "not-a-url-test-password");
        assert.throws(
            () => connectionSettings({ STASH_DATABASE_URL_FILE: file }),
            (error) =>
                error instanceof Error &&
                !error.message.includes("test-password"),
        );
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});
test("local connections default to no TLS with bounded pool and timeouts", () => {
    const settings = connectionSettings(base);
    assert.equal(settings.options.ssl, false);
    assert.equal(settings.options.max, 5);
    assert.equal(settings.statementTimeout, 15000);
});
test("TLS verifies certificates and expands escaped CA newlines", () => {
    const settings = connectionSettings({
        ...base,
        DATABASE_SSL: "true",
        DATABASE_SSL_CA: "first\\nsecond",
    });
    assert.deepEqual(settings.options.ssl, {
        rejectUnauthorized: true,
        ca: "first\nsecond",
    });
});
test("invalid URLs and unsafe pool or timeout values fail without exposing credentials", () => {
    for (const env of [
        {},
        { DATABASE_URL: "https://secret:password@host" },
        { ...base, DATABASE_POOL_MAX: "0" },
        { ...base, DATABASE_POOL_MAX: "101" },
        { ...base, DATABASE_STATEMENT_TIMEOUT_MS: "-1" },
        { ...base, DATABASE_SSL: "prefer" },
        { ...base, DATABASE_URL: "postgresql://host/db?sslmode=disable" },
    ]) {
        assert.throws(
            () => connectionSettings(env),
            (error) =>
                error instanceof Error && !error.message.includes("password"),
        );
    }
});
