import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DEFAULT_CIPHERS } from "node:tls";

import { connectionSettings } from "../connection-settings";
import { closeDatabase, transactionClient } from "../transaction";

const base = { DATABASE_URL: "postgresql://localhost/stash" };
test("supervised session identity is explicit and cannot be overridden by URL startup parameters", () => {
    const env = {
        ...base,
        STASH_DATABASE_APPLICATION_NAME:
            "stash-web-01234567-89ab-cdef-0123-456789abcdef",
    };
    assert.equal(
        connectionSettings(env).options.connection?.application_name,
        env.STASH_DATABASE_APPLICATION_NAME,
    );
    for (const suffix of [
        "application_name=other",
        "options=-c%20application_name%3Dother",
        "OPTIONS=anything",
    ]) {
        assert.throws(
            () =>
                connectionSettings({
                    ...env,
                    DATABASE_URL: `${base.DATABASE_URL}?${suffix}`,
                }),
            /session identity/,
        );
    }
    assert.throws(
        () =>
            connectionSettings({
                ...env,
                STASH_DATABASE_APPLICATION_NAME: "bad\nidentity",
            }),
        /application name/,
    );
    assert.equal(
        connectionSettings(base).options.connection?.application_name,
        "stash",
    );
});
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
test("custom hosts default to verified TLS and accept an explicit opt-out", () => {
    const remote = { DATABASE_URL: "postgresql://db.example.test/stash" };
    const ssl = connectionSettings(remote).options.ssl;
    assert.ok(ssl);
    assert.equal(ssl.rejectUnauthorized, true);
    assert.equal(ssl.ecdhCurve, "?SecP384r1MLKEM1024:?MLKEM1024:DEFAULT");
    const suites = ssl.ciphers?.split(":") ?? [];
    assert.equal(suites[0], "TLS_CHACHA20_POLY1305_SHA256");
    assert.deepEqual(new Set(suites), new Set(DEFAULT_CIPHERS.split(":")));
    assert.equal(
        connectionSettings({ ...remote, DATABASE_SSL: "false" }).options.ssl,
        false,
    );
    assert.deepEqual(
        connectionSettings({
            DATABASE_URL: `${base.DATABASE_URL}?host=db.example.test`,
        }).options.ssl,
        ssl,
    );
});
test("pool closure shares one drain and prevents reopening until it settles", async () => {
    const priorUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = base.DATABASE_URL;
    try {
        const client = transactionClient();
        const drained = closeDatabase();
        assert.equal(closeDatabase(), drained);
        assert.throws(transactionClient, /connections are closing/);
        await drained;
        assert.notEqual(transactionClient(), client);
    } finally {
        await closeDatabase();
        if (priorUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = priorUrl;
    }
});
test("TLS verifies certificates and expands escaped CA newlines", () => {
    const settings = connectionSettings({
        ...base,
        DATABASE_SSL: "true",
        DATABASE_SSL_CA: "first\\nsecond",
    });
    const ssl = settings.options.ssl;
    assert.ok(ssl);
    assert.equal(ssl.rejectUnauthorized, true);
    assert.equal(ssl.ca, "first\nsecond");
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
