import assert from "node:assert/strict";
import { constants } from "node:fs";
import fsPromises, {
    access,
    mkdtemp,
    readdir,
    readFile,
    readlink,
    rm,
    stat,
    statfs,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import {
    dumpDatabase,
    withDatabaseEnvironment,
} from "../../src/services/backups/database.js";
import { runBackupProcess } from "../../src/services/backups/process.js";

const hasProcDescriptors = (): false | Promise<boolean> =>
    process.platform === "linux" &&
    stat("/proc/self/fd").then(
        (entry) => entry.isDirectory(),
        () => false,
    );

const hasSharedMemory = (): Promise<boolean> =>
    access("/dev/shm", constants.W_OK)
        .then(() => statfs("/dev/shm"))
        .then(
            (filesystem) => filesystem.type === 0x01021994,
            () => false,
        );

test("PostgreSQL tooling receives credentials through a private file or inherited Linux descriptor", async (t) => {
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
        async (env, passwordDescriptor) => {
            assert.ok(env.PGDATABASE);
            assert.ok(env.PGPASSFILE);
            assert.equal(new URL(env.PGDATABASE).password, "");
            assert.equal(env.PGPASSWORD, undefined);
            assert.equal(env.UNRELATED_SECRET, undefined);
            assert.equal(env.PGSSLMODE, "disable");
            const expected = "*:*:*:*:secret\\:with\\\\slashes\n";
            if (await hasProcDescriptors()) {
                assert.equal(env.PGPASSFILE, "/proc/self/fd/3");
                assert.equal(typeof passwordDescriptor, "number");
                const descriptorPath = `/proc/self/fd/${passwordDescriptor}`;
                const backingFile = await readlink(descriptorPath);
                assert.match(backingFile, /\(deleted\)$/);
                assert.ok(
                    backingFile.startsWith(
                        (await hasSharedMemory()) ? "/dev/shm/" : `${root}/`,
                    ),
                );
                assert.equal((await stat(descriptorPath)).mode & 0o777, 0o600);
                const [workspace] = await readdir(root);
                assert.deepEqual(await readdir(join(root, workspace)), []);

                const received: Buffer[] = [];
                await runBackupProcess({
                    executable: process.execPath,
                    args: [
                        "-e",
                        "process.stdout.write(require('node:fs').readFileSync(process.env.PGPASSFILE))",
                    ],
                    env,
                    passwordDescriptor,
                    output: new Writable({
                        write(chunk, _encoding, done) {
                            received.push(chunk);
                            done();
                        },
                    }),
                    timeoutMs: 5000,
                });
                assert.equal(Buffer.concat(received).toString(), expected);
            } else {
                assert.equal(passwordDescriptor, undefined);
                assert.equal(await readFile(env.PGPASSFILE, "utf8"), expected);
                if (process.platform !== "win32")
                    assert.equal(
                        (await stat(env.PGPASSFILE)).mode & 0o777,
                        0o600,
                    );
            }
        },
    );
    assert.deepEqual(await readdir(root), []);
});

test("a full Linux memory filesystem falls back to an unlinked workspace descriptor", async (t) => {
    if (!(await hasProcDescriptors()) || !(await hasSharedMemory())) {
        t.skip("Linux memory filesystem unavailable");
        return;
    }
    const root = await mkdtemp(join(tmpdir(), "stash-db-fd-fallback-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const originalOpen = fsPromises.open;
    let forced = false;
    t.mock.method(
        fsPromises,
        "open",
        async (...args: Parameters<typeof originalOpen>) => {
            const file = await originalOpen(...args);
            const [path] = args;
            if (
                typeof path === "string" &&
                path.startsWith("/dev/shm/.stash-pgpass-")
            ) {
                forced = true;
                t.mock.method(file, "writeFile", async () => {
                    throw Object.assign(new Error("Test tmpfs full"), {
                        code: "ENOSPC",
                    });
                });
            }
            return file;
        },
    );
    syncBuiltinESMExports();
    t.after(() => {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    });

    await withDatabaseEnvironment(
        {
            workingDirectory: root,
            env: { DATABASE_URL: "postgres://owner:fixture@localhost/example" },
        },
        async (env, descriptor) => {
            assert.equal(forced, true);
            assert.equal(env.PGPASSFILE, "/proc/self/fd/3");
            const backingFile = await readlink(`/proc/self/fd/${descriptor}`);
            assert.ok(backingFile.startsWith(`${root}/`));
            assert.match(backingFile, /\(deleted\)$/);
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
                    DATABASE_URL:
                        "postgres://owner:private@db.example.test/example?gssencmode=prefer",
                    DATABASE_SSL_CA: "test\\ncertificate",
                    STASH_PG_CHANNEL_BINDING: "disable",
                },
            },
            async (env) => {
                assert.equal(env.PGSSLMODE, "verify-full");
                assert.equal(
                    new URL(env.PGDATABASE ?? "").searchParams.get(
                        "gssencmode",
                    ),
                    "disable",
                );
                assert.equal(
                    new URL(env.PGDATABASE ?? "").searchParams.get(
                        "channel_binding",
                    ),
                    "disable",
                );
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

test("explicit native channel binding requires verified TLS and agrees with the URL", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-db-channel-binding-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const env = {
        DATABASE_URL: "postgres://owner:private@db.example.test/example",
        STASH_PG_CHANNEL_BINDING: "disable",
    };
    for (const invalid of [
        { ...env, STASH_PG_CHANNEL_BINDING: "invalid" },
        { ...env, DATABASE_SSL: "false" },
        { ...env, DATABASE_URL: `${env.DATABASE_URL}?channel_binding=require` },
    ]) {
        await assert.rejects(
            withDatabaseEnvironment(
                { workingDirectory: root, env: invalid },
                async () => assert.fail("must not run without a valid policy"),
            ),
            /STASH_PG_CHANNEL_BINDING/,
        );
    }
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
