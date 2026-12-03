import assert from "node:assert/strict";
import {
    chmod,
    mkdir,
    mkdtemp,
    readFile,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { provisionDatabaseCredentials } from "./database-credentials.mjs";

test("database passwords are independent, persistent and never silently rotated", async () => {
    const directory = await mkdtemp(join(tmpdir(), "stash-credentials-"));
    try {
        const admin = join(directory, "admin");
        const runtime = join(directory, "runtime");
        const database = join(directory, "postgres-data");
        await mkdir(database);
        await provisionDatabaseCredentials(admin, runtime, {}, database);
        const first = await readFile(join(admin, "password"), "utf8");
        const second = await readFile(join(runtime, "password"), "utf8");
        assert.match(first, /^[a-f0-9]{64}$/);
        assert.notEqual(first, second);
        await provisionDatabaseCredentials(admin, runtime, {}, database);
        assert.equal(await readFile(join(admin, "password"), "utf8"), first);
        assert.equal(
            new URL(await readFile(join(runtime, "database-url"), "utf8"))
                .password,
            second,
        );
        await assert.rejects(
            provisionDatabaseCredentials(
                admin,
                runtime,
                { POSTGRES_PASSWORD: "b".repeat(64) },
                database,
            ),
            /does not match/,
        );
        assert.equal(await readFile(join(admin, "password"), "utf8"), first);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test("existing deployment passwords can initialise the secret files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "stash-credentials-"));
    try {
        const admin = join(directory, "admin"),
            runtime = join(directory, "runtime");
        const database = join(directory, "postgres-data");
        await mkdir(database);
        await provisionDatabaseCredentials(
            admin,
            runtime,
            {
                POSTGRES_PASSWORD: "p@ss:word",
                STASH_DB_PASSWORD: "a".repeat(32),
            },
            database,
        );
        const url = new URL(
            await readFile(join(admin, "database-url"), "utf8"),
        );
        assert.equal(decodeURIComponent(url.password), "p@ss:word");
        assert.equal(
            await readFile(join(runtime, "password"), "utf8"),
            "a".repeat(32),
        );
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

async function credentialFixture(t, initialized = false) {
    const directory = await mkdtemp(join(tmpdir(), "stash-credentials-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const admin = join(directory, "admin");
    const runtime = join(directory, "runtime");
    const database = join(directory, "postgres-data");
    await mkdir(database);
    if (initialized) {
        await mkdir(join(database, "18", "docker"), { recursive: true });
        await writeFile(join(database, "18", "docker", "PG_VERSION"), "18\n");
    }
    return { admin, runtime, database };
}

test("provisioning restricts new and existing saved credentials to their owner", {
    skip: process.platform === "win32",
}, async (t) => {
    const { admin, runtime, database } = await credentialFixture(t);
    await mkdir(admin);
    await chmod(admin, 0o755);
    for (const name of ["password", "database-url"]) {
        const path = join(admin, name);
        await writeFile(path, "saved-admin");
        await chmod(path, 0o644);
    }
    await provisionDatabaseCredentials(admin, runtime, {}, database);
    assert.equal(
        await readFile(join(admin, "password"), "utf8"),
        "saved-admin",
    );
    for (const directory of [admin, runtime]) {
        assert.equal((await stat(directory)).mode & 0o777, 0o700);
        for (const name of ["password", "database-url"])
            assert.equal(
                (await stat(join(directory, name))).mode & 0o777,
                0o600,
            );
    }
});

test("existing database data requires both legacy passwords before either secret is written", async (t) => {
    for (const environment of [
        {},
        { POSTGRES_PASSWORD: "existing-admin-password" },
        { STASH_DB_PASSWORD: "existing-runtime-password" },
    ]) {
        const { admin, runtime, database } = await credentialFixture(t, true);
        await assert.rejects(
            provisionDatabaseCredentials(admin, runtime, environment, database),
            (error) =>
                /Existing PostgreSQL data/.test(error.message) &&
                /Restore the secret volume or supply the existing/.test(
                    error.message,
                ) &&
                !error.message.includes("existing-admin-password") &&
                !error.message.includes("existing-runtime-password"),
        );
        await assert.rejects(readFile(join(admin, "password")), {
            code: "ENOENT",
        });
        await assert.rejects(readFile(join(runtime, "password")), {
            code: "ENOENT",
        });
        await provisionDatabaseCredentials(
            admin,
            runtime,
            {
                POSTGRES_PASSWORD: "existing-admin-password",
                STASH_DB_PASSWORD: "existing-runtime-password",
            },
            database,
        );
        assert.equal(
            await readFile(join(admin, "password"), "utf8"),
            "existing-admin-password",
        );
        assert.equal(
            await readFile(join(runtime, "password"), "utf8"),
            "existing-runtime-password",
        );
    }
});

test("existing database data reuses saved secrets without requiring password environment variables", async (t) => {
    const { admin, runtime, database } = await credentialFixture(t, true);
    await provisionDatabaseCredentials(
        admin,
        runtime,
        {
            POSTGRES_PASSWORD: "saved-admin",
            STASH_DB_PASSWORD: "saved-runtime",
        },
        database,
    );
    await provisionDatabaseCredentials(admin, runtime, {}, database);
    assert.equal(
        await readFile(join(admin, "password"), "utf8"),
        "saved-admin",
    );
    assert.equal(
        await readFile(join(runtime, "password"), "utf8"),
        "saved-runtime",
    );
});

test("a missing runtime secret can be restored without replacing the saved administrator secret", async (t) => {
    const { admin, runtime, database } = await credentialFixture(t, true);
    await mkdir(admin);
    await writeFile(join(admin, "password"), "saved-admin");
    await assert.rejects(
        provisionDatabaseCredentials(admin, runtime, {}, database),
        /existing STASH_DB_PASSWORD/,
    );
    await assert.rejects(readFile(join(runtime, "password")), {
        code: "ENOENT",
    });
    await provisionDatabaseCredentials(
        admin,
        runtime,
        { STASH_DB_PASSWORD: "restored-runtime" },
        database,
    );
    assert.equal(
        await readFile(join(admin, "password"), "utf8"),
        "saved-admin",
    );
    assert.equal(
        await readFile(join(runtime, "password"), "utf8"),
        "restored-runtime",
    );
});

test("invalid or mismatched runtime credentials cannot leave a new administrator secret behind", async (t) => {
    for (const supplied of [
        "invalid\npassword",
        "invalid\rpassword",
        "invalid\0password",
    ]) {
        const { admin, runtime, database } = await credentialFixture(t);
        await assert.rejects(
            provisionDatabaseCredentials(
                admin,
                runtime,
                { STASH_DB_PASSWORD: supplied },
                database,
            ),
            /runtime database password is invalid/,
        );
        await assert.rejects(readFile(join(admin, "password")), {
            code: "ENOENT",
        });
        await assert.rejects(readFile(join(runtime, "password")), {
            code: "ENOENT",
        });
    }
    const { admin, runtime, database } = await credentialFixture(t);
    await mkdir(runtime);
    await writeFile(join(runtime, "password"), "saved-runtime");
    await assert.rejects(
        provisionDatabaseCredentials(
            admin,
            runtime,
            { STASH_DB_PASSWORD: "different-runtime" },
            database,
        ),
        /does not match/,
    );
    await assert.rejects(readFile(join(admin, "password")), { code: "ENOENT" });
    assert.equal(
        await readFile(join(runtime, "password"), "utf8"),
        "saved-runtime",
    );
});

test("malformed existing secrets fail without creating the other credential", async (t) => {
    const { admin, runtime, database } = await credentialFixture(t);
    await mkdir(runtime);
    await writeFile(join(runtime, "password"), "saved\rpassword");
    await assert.rejects(
        provisionDatabaseCredentials(admin, runtime, {}, database),
        /runtime database password is invalid/,
    );
    await assert.rejects(readFile(join(admin, "password")), { code: "ENOENT" });
});

test("an unavailable database mount or invalid marker fails before writing credentials", async (t) => {
    const { admin, runtime, database } = await credentialFixture(t);
    await assert.rejects(
        provisionDatabaseCredentials(
            admin,
            runtime,
            {},
            join(database, "missing"),
        ),
        /data volume could not be inspected/,
    );
    await mkdir(join(database, "18", "docker", "PG_VERSION"), {
        recursive: true,
    });
    await assert.rejects(
        provisionDatabaseCredentials(admin, runtime, {}, database),
        /initialization marker is invalid/,
    );
    await assert.rejects(readFile(join(admin, "password")), { code: "ENOENT" });
    await assert.rejects(readFile(join(runtime, "password")), {
        code: "ENOENT",
    });
});
