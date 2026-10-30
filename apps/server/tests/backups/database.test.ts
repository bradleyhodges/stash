import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import {
    dumpDatabase,
    withDatabaseEnvironment,
} from "../../src/services/backups/database.js";

test("PostgreSQL tooling receives credentials only through a private temporary password file", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-db-env-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const password = "secret:with\\slashes";
    await withDatabaseEnvironment(
        {
            workingDirectory: root,
            env: {
                DATABASE_URL: `postgres://owner:${encodeURIComponent(password)}@localhost:5432/example`,
                DATABASE_SSL: "false",
                UNRELATED_SECRET: "hidden",
            },
        },
        async (env) => {
            assert.ok(env.PGDATABASE);
            assert.ok(env.PGPASSFILE);
            assert.equal(new URL(env.PGDATABASE).password, "");
            assert.equal(env.PGPASSWORD, undefined);
            assert.equal(env.UNRELATED_SECRET, undefined);
            assert.equal(env.PGSSLMODE, "disable");
            assert.equal(
                await readFile(env.PGPASSFILE, "utf8"),
                "*:*:*:*:secret\\:with\\\\slashes\n",
            );
            if (process.platform !== "win32")
                assert.equal((await stat(env.PGPASSFILE)).mode & 0o777, 0o600);
        },
    );
    assert.deepEqual(await readdir(root), []);
});

test("TLS is verified and temporary certificate/password files are removed even after failure", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-db-tls-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    await assert.rejects(
        withDatabaseEnvironment(
            {
                workingDirectory: root,
                env: {
                    DATABASE_URL: "postgres://owner:private@localhost/example",
                    DATABASE_SSL: "true",
                    DATABASE_SSL_CA: "test\\ncertificate",
                },
            },
            async (env) => {
                assert.equal(env.PGSSLMODE, "verify-full");
                assert.ok(env.PGSSLROOTCERT);
                assert.equal(
                    await readFile(env.PGSSLROOTCERT, "utf8"),
                    "test\ncertificate",
                );
                throw new Error("operation failed");
            },
        ),
        /operation failed/,
    );
    assert.deepEqual(await readdir(root), []);
});

test("password-file overrides and multiline passwords are rejected without secret disclosure", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-db-invalid-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    for (const url of [
        "postgres://owner:private@localhost/example?password=private",
        "postgres://owner:private%0Ainjected@localhost/example",
        "postgres://owner:private@localhost/example?passfile=/elsewhere",
    ]) {
        await assert.rejects(
            withDatabaseEnvironment(
                { workingDirectory: root, env: { DATABASE_URL: url } },
                async () => assert.fail("must not run"),
            ),
            (error) =>
                error instanceof Error && !error.message.includes("private"),
        );
    }
    assert.deepEqual(await readdir(root), []);
});

test("an explicitly invalid backup owner connection never falls back to runtime credentials", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-db-owner-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    for (const migrationURL of ["", "invalid-private-owner-url"])
        await assert.rejects(
            dumpDatabase({
                workingDirectory: root,
                output: join(root, "database.dump"),
                env: {
                    DATABASE_URL:
                        "postgres://runtime:private@localhost/example",
                    STASH_DATABASE_URL_FILE: join(root, "missing-runtime-url"),
                    MIGRATION_DATABASE_URL: migrationURL,
                },
            }),
            (error) =>
                error instanceof Error &&
                !error.message.includes("private") &&
                !error.message.includes("connection file"),
        );

    assert.deepEqual(await readdir(root), []);
});
