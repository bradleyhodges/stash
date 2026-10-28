import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { withDatabaseEnvironment } from "../../src/services/backups/database.js";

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
            assert.equal(new URL(env.PGDATABASE as string).password, "");
            assert.equal(env.PGPASSWORD, undefined);
            assert.equal(env.UNRELATED_SECRET, undefined);
            assert.equal(env.PGSSLMODE, "disable");
            assert.equal(
                await readFile(env.PGPASSFILE as string, "utf8"),
                "*:*:*:*:secret\\:with\\\\slashes\n",
            );
            if (process.platform !== "win32")
                assert.equal(
                    (await stat(env.PGPASSFILE as string)).mode & 0o777,
                    0o600,
                );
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
                assert.equal(
                    await readFile(env.PGSSLROOTCERT as string, "utf8"),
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
