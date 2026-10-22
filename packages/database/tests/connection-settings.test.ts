import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionSettings } from "../connection-settings";

const base = { DATABASE_URL: "postgresql://localhost/stash" };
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
