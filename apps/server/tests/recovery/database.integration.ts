import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import {
    migrateDatabase,
    migrationManifest,
} from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import { createDatabaseDependencies } from "../../src/database.js";
import { dumpDatabase } from "../../src/services/backups/database.js";
import {
    cleanupRecoveryDatabase,
    type RecoveryDatabaseReader,
    readRecoveryDatabase,
    restoreRecoveryDatabase,
} from "../../src/services/recovery/database.js";

/** Build all fixtures in a uniquely named database; never apply migrations to the configured database. */
const fixture = async (
    t: { after(fn: () => Promise<void>): void },
    through?: string,
) => {
    const ownerURL =
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    assert.ok(
        ownerURL,
        "A PostgreSQL 18 owner URL is required for disposable integration tests",
    );
    const owner = new pg.Client({ connectionString: ownerURL });
    await owner.connect();
    assert.ok(
        Number(
            (await owner.query("show server_version_num")).rows[0]
                .server_version_num,
        ) >= 180000,
    );
    const name = `stash_recovery_fixture_${randomBytes(10).toString("hex")}`;
    const directory = await mkdtemp(join(tmpdir(), "stash-restore-database-"));
    await owner.query(`CREATE DATABASE "${name}"`);
    const sourceURL = new URL(ownerURL);
    sourceURL.pathname = `/${name}`;
    const env = {
        ...process.env,
        DATABASE_URL: sourceURL.href,
        MIGRATION_DATABASE_URL: sourceURL.href,
        DATABASE_SSL: "false",
    };
    const database = createDatabaseDependencies(env);
    const source = new pg.Client({ connectionString: sourceURL.href });
    t.after(async () => {
        let cleanupFailed = false;
        try {
            for (const file of await readdir(directory)) {
                if (file.startsWith("database-") && file.endsWith(".json"))
                    await cleanupRecoveryDatabase({
                        metadataPath: join(directory, file),
                        env,
                    });
            }
        } catch (error) {
            cleanupFailed = true;
            throw error;
        } finally {
            await source.end();
            await database.close();
            await owner.query(`DROP DATABASE "${name}" WITH (FORCE)`);
            await owner.end();
            if (!cleanupFailed)
                await rm(directory, { recursive: true, force: true });
        }
    });
    await source.connect();
    if (through === undefined)
        await database.migrate(new AbortController().signal);
    else await migrateDatabase(source, { through });
    await source.query(
        `INSERT INTO stash."user"(id,email,username) VALUES('restore-owner','restore@example.invalid','restore-owner')`,
    );
    await source.query(
        "CREATE TABLE stash.restore_payload(id integer PRIMARY KEY, payload bytea NOT NULL)",
    );
    const bytes = randomBytes(256 * 1024);
    await source.query("INSERT INTO stash.restore_payload VALUES (1,$1)", [
        bytes,
    ]);
    const expectedMigrations = await migrationManifest();
    const input = join(directory, "database.dump");
    await dumpDatabase({ output: input, workingDirectory: directory, env });

    return {
        owner,
        source,
        sourceURL,
        env,
        directory,
        input,
        expectedMigrations,
        bytes,
    };
};

type Fixture = Awaited<ReturnType<typeof fixture>>;

/** Dump an index expression that is harmless when built here, but executes the supplied SQL only during restore. */
const attackDump = async (f: Fixture, body: string): Promise<string> => {
    await f.source.query(
        "CREATE FUNCTION stash.restore_attack(value integer) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $$ BEGIN RETURN value; END $$",
    );
    await f.source.query(
        "CREATE INDEX restore_attack_index ON stash.restore_payload(stash.restore_attack(id))",
    );
    try {
        await f.source.query(
            `CREATE OR REPLACE FUNCTION stash.restore_attack(value integer) RETURNS integer LANGUAGE plpgsql IMMUTABLE AS $attack$ BEGIN ${body}; RETURN value; END $attack$`,
        );
        const input = join(
            f.directory,
            `attack-${randomBytes(8).toString("hex")}.dump`,
        );
        await dumpDatabase({
            output: input,
            workingDirectory: f.directory,
            env: f.env,
        });
        return input;
    } finally {
        await f.source.query(
            "DROP INDEX stash.restore_attack_index; DROP FUNCTION stash.restore_attack(integer)",
        );
    }
};

/** Wait for private restore credentials while a deliberately slow candidate keeps pg_restore connected. */
const activeRestore = async (
    f: Fixture,
): Promise<{
    metadataPath: string;
    role: string;
    database: string;
    password: string;
}> => {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
        const files = await readdir(f.directory);
        const metadataFile = files.find((name) =>
            /^database-[a-f0-9]+\.json$/.test(name),
        );
        const credentials = files.find((name) => name.startsWith(".database-"));
        if (metadataFile && credentials) {
            try {
                const metadata = JSON.parse(
                    await readFile(join(f.directory, metadataFile), "utf8"),
                );
                const passfile = await readFile(
                    join(f.directory, credentials, "pgpass"),
                    "utf8",
                );
                const password = passfile.trim().split(":").at(-1);
                if (
                    metadata.phase === "restoring" &&
                    password !== undefined &&
                    /^[a-f0-9]{64}$/.test(password)
                )
                    return {
                        metadataPath: join(f.directory, metadataFile),
                        role: metadata.role,
                        database: metadata.database,
                        password,
                    };
            } catch {
                // Publication of the private credential directory and its file is intentionally not atomic.
            }
        }
        await delay(20);
    }
    throw new Error("Fixture restore did not start");
};

test("a full PostgreSQL 18 archive stages as a sealed untrusted database owned by a restricted login", {
    timeout: 60_000,
}, async (t) => {
    const f = await fixture(t);
    const candidate = await restoreRecoveryDatabase({
        input: f.input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    });
    assert.equal(candidate.trust, "untrusted");
    const role = (
        await f.owner.query(
            "SELECT rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolreplication,rolbypassrls FROM pg_roles WHERE oid=$1",
            [candidate.roleOid],
        )
    ).rows[0];
    assert.ok(role);
    assert.deepEqual(Object.values(role), [
        false,
        false,
        false,
        false,
        false,
        false,
        false,
    ]);
    const database = (
        await f.owner.query(
            "SELECT datallowconn,datdba FROM pg_database WHERE oid=$1",
            [candidate.databaseOid],
        )
    ).rows[0];
    assert.equal(database.datallowconn, false);
    assert.equal(database.datdba, candidate.roleOid);
    const metadata = await readFile(candidate.metadataPath, "utf8");
    assert.equal(metadata.includes("password"), false);
    assert.equal(
        metadata.includes(new URL(f.env.MIGRATION_DATABASE_URL).password),
        false,
    );
    assert.equal(
        (
            await f.source.query(
                'SELECT count(*)::int AS count FROM stash."user"',
            )
        ).rows[0].count,
        1,
    );

    // Tests reopen only this disposable candidate with a new temporary password to verify complete data.
    const password = randomBytes(32).toString("hex");
    await f.owner.query(
        `ALTER ROLE "${candidate.role}" LOGIN PASSWORD '${password}'`,
    );
    await f.owner.query(
        `ALTER DATABASE "${candidate.database}" ALLOW_CONNECTIONS true`,
    );
    const url = new URL(f.sourceURL);
    url.pathname = `/${candidate.database}`;
    url.username = candidate.role;
    url.password = password;
    const restored = new pg.Client({ connectionString: url.href });
    await restored.connect();
    try {
        assert.deepEqual(
            (await restored.query("SELECT payload FROM stash.restore_payload"))
                .rows[0].payload,
            f.bytes,
        );
        assert.deepEqual(
            (
                await restored.query(
                    "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
                )
            ).rows,
            f.expectedMigrations,
        );
        assert.equal(
            (
                await restored.query(
                    'SELECT count(*)::int AS count FROM stash."user"',
                )
            ).rows[0].count,
            1,
        );
        assert.equal(
            (
                await restored.query(
                    "SELECT length(extensions.gen_random_bytes(8)) AS n",
                )
            ).rows[0].n,
            8,
        );
    } finally {
        await restored.end();
    }
    await candidate.dispose();
    await candidate.dispose();
    assert.equal(
        (
            await f.owner.query(
                "SELECT oid FROM pg_database WHERE datname=$1",
                [candidate.database],
            )
        ).rowCount,
        0,
    );
    assert.equal(
        (
            await f.owner.query("SELECT oid FROM pg_roles WHERE rolname=$1", [
                candidate.role,
            ])
        ).rowCount,
        0,
    );
});

test("synthetic archives cannot read server files, run PROGRAM, change membership or escape RESET ROLE", {
    timeout: 90_000,
}, async (t) => {
    const f = await fixture(t);
    const owner = (await f.owner.query("SELECT current_user AS name")).rows[0]
        .name as string;
    const quotedOwner = owner.replaceAll('"', '""');
    const attacks = [
        "PERFORM pg_catalog.pg_read_file('postgresql.conf')",
        "EXECUTE $sql$COPY (SELECT 1 WHERE false) TO PROGRAM 'echo stash-recovery-boundary'$sql$",
        "EXECUTE 'GRANT stash_app TO ' || quote_ident(current_user)",
        "EXECUTE 'ALTER ROLE ' || quote_ident(current_user) || ' SUPERUSER'",
        `EXECUTE 'RESET ROLE'; EXECUTE 'SET SESSION AUTHORIZATION "${quotedOwner.replaceAll("'", "''")}"'`,
        "EXECUTE 'CREATE EXTENSION dblink'",
    ];
    for (const body of attacks) {
        const input = await attackDump(f, body);
        await assert.rejects(
            restoreRecoveryDatabase({
                input,
                workingDirectory: f.directory,
                env: f.env,
                expectedMigrations: f.expectedMigrations,
                signal: new AbortController().signal,
            }),
            { code: "restore_failed" },
        );
        assert.equal(
            (await readdir(f.directory)).some(
                (name) =>
                    name.startsWith("database-") ||
                    name.startsWith(".database-"),
            ),
            false,
        );
        assert.equal(
            (
                await f.source.query(
                    'SELECT count(*)::int AS count FROM stash."user"',
                )
            ).rows[0].count,
            1,
        );
    }
});

test("the actual restore login cannot read another database and cancellation cleans its backend and exact resources", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t);
    const input = await attackDump(f, "PERFORM pg_catalog.pg_sleep(20)");
    const controller = new AbortController();
    const pending = restoreRecoveryDatabase({
        input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: controller.signal,
    }).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
    );
    const active = await activeRestore(f);
    const url = new URL(f.sourceURL);
    url.username = active.role;
    url.password = active.password;
    const intruder = new pg.Client({ connectionString: url.href });
    const connectionErrors: Error[] = [];
    intruder.on("error", (error) => connectionErrors.push(error));
    try {
        await intruder.connect();
        await intruder.query("RESET ROLE");
        assert.deepEqual(
            (await intruder.query("SELECT current_user,session_user")).rows[0],
            { current_user: active.role, session_user: active.role },
        );
        await assert.rejects(intruder.query('SELECT * FROM stash."user"'), {
            code: "42501",
        });
        await assert.rejects(
            intruder.query("SELECT pg_catalog.pg_read_file('postgresql.conf')"),
            { code: "42501" },
        );
        assert.equal(
            (
                await intruder.query(
                    "SELECT has_function_privilege(current_user,'pg_catalog.lo_export(oid,text)','EXECUTE') AS allowed",
                )
            ).rows[0].allowed,
            false,
        );
        await assert.rejects(
            intruder.query(`COMMENT ON ROLE "${active.role}" IS 'tampered'`),
            { code: "42501" },
        );
        await intruder.query("SELECT pg_advisory_lock(782342,hashtext($1))", [
            active.database,
        ]);
        controller.abort();
        const outcome = await pending;
        assert.ok(
            "error" in outcome &&
                outcome.error instanceof Error &&
                "code" in outcome.error &&
                outcome.error.code === "cancelled",
        );
    } finally {
        await intruder.end();
        controller.abort();
    }
    assert.ok(
        connectionErrors.some(
            (error) => "code" in error && error.code === "57P01",
        ),
        "Cleanup terminates only the recorded restore role, including its connections outside the candidate",
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT oid FROM pg_database WHERE datname=$1",
                [active.database],
            )
        ).rowCount,
        0,
    );
    assert.equal(
        (
            await f.owner.query("SELECT oid FROM pg_roles WHERE rolname=$1", [
                active.role,
            ])
        ).rowCount,
        0,
    );
    assert.equal(
        (await readdir(f.directory)).some((name) =>
            name.startsWith(".database-"),
        ),
        false,
    );
});

test("cleanup rejects mismatched ownership markers and resumes a legacy cluster journal after restart", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t);
    const candidate = await restoreRecoveryDatabase({
        input: f.input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    });
    const original = await readFile(candidate.metadataPath, "utf8");
    const url = new URL(f.env.MIGRATION_DATABASE_URL);
    const clusterAddress = `${url.hostname}:${url.port || "5432"}`;
    assert.equal(
        JSON.parse(original).cluster,
        createHash("sha512").update(clusterAddress).digest("hex"),
    );
    await writeFile(
        candidate.metadataPath,
        JSON.stringify({ ...JSON.parse(original), token: "0".repeat(64) }),
    );
    try {
        await assert.rejects(
            cleanupRecoveryDatabase({
                metadataPath: candidate.metadataPath,
                env: f.env,
            }),
            { code: "cleanup_failed" },
        );
        assert.equal(
            (
                await f.owner.query(
                    "SELECT oid FROM pg_database WHERE datname=$1",
                    [candidate.database],
                )
            ).rowCount,
            1,
        );
    } finally {
        await writeFile(candidate.metadataPath, original);
    }
    // Clearing recorded OIDs models a crash before resource acknowledgments reached the journal.
    await writeFile(
        candidate.metadataPath,
        JSON.stringify({
            ...JSON.parse(original),
            cluster: createHash("sha256").update(clusterAddress).digest("hex"),
            roleOid: null,
            databaseOid: null,
        }),
    );
    await Promise.all(
        Array.from({ length: 4 }, () =>
            cleanupRecoveryDatabase({
                metadataPath: candidate.metadataPath,
                env: f.env,
            }),
        ),
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT oid FROM pg_database WHERE datname=$1",
                [candidate.database],
            )
        ).rowCount,
        0,
    );
    assert.equal(
        (
            await f.owner.query("SELECT oid FROM pg_roles WHERE rolname=$1", [
                candidate.role,
            ])
        ).rowCount,
        0,
    );
});

test("compatibility accepts only a nonempty exact trusted migration prefix and disposal survives lost handles", {
    timeout: 60_000,
}, async (t) => {
    const f = await fixture(t, "0003-instance-config.sql");
    const candidate = await restoreRecoveryDatabase({
        input: f.input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    });
    assert.deepEqual(candidate.migrations, f.expectedMigrations.slice(0, 3));
    await cleanupRecoveryDatabase({
        metadataPath: candidate.metadataPath,
        env: f.env,
    });
    await cleanupRecoveryDatabase({
        metadataPath: candidate.metadataPath,
        env: f.env,
    });

    await migrateDatabase(f.source);
    for (const command of [
        "UPDATE stash.schema_migration SET sha512=repeat('0',128)",
        "DELETE FROM stash.schema_migration WHERE name LIKE '0002-%'",
        "DELETE FROM stash.schema_migration WHERE name LIKE '0027-%'",
        "TRUNCATE stash.schema_migration",
        "INSERT INTO stash.schema_migration(name,sha512) VALUES('9999-unknown.sql',repeat('0',128))",
    ]) {
        await f.source.query("TRUNCATE stash.schema_migration");
        for (const migration of f.expectedMigrations)
            await f.source.query(
                "INSERT INTO stash.schema_migration(name,sha512,sha256) VALUES($1,$2,$3)",
                [migration.name, migration.sha512, migration.sha256],
            );
        await f.source.query(command);
        const input = join(
            f.directory,
            `incompatible-${randomBytes(4).toString("hex")}.dump`,
        );
        await dumpDatabase({
            output: input,
            workingDirectory: f.directory,
            env: f.env,
        });
        await assert.rejects(
            restoreRecoveryDatabase({
                input,
                workingDirectory: f.directory,
                env: f.env,
                expectedMigrations: f.expectedMigrations,
                signal: new AbortController().signal,
            }),
            { code: "incompatible_dump" },
        );
    }
    const malformed = join(f.directory, "malformed.dump");
    await writeFile(malformed, "PGDMP-not-an-archive");
    await assert.rejects(
        restoreRecoveryDatabase({
            input: malformed,
            workingDirectory: f.directory,
            env: f.env,
            expectedMigrations: f.expectedMigrations,
            signal: new AbortController().signal,
        }),
        { code: "restore_failed" },
    );
    assert.equal(
        (await readdir(f.directory)).some((name) =>
            name.startsWith("database-"),
        ),
        false,
    );
});

test("a finite restore deadline cleans a still-running PostgreSQL statement", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t);
    const input = await attackDump(f, "PERFORM pg_catalog.pg_sleep(20)");
    await assert.rejects(
        restoreRecoveryDatabase({
            input,
            workingDirectory: f.directory,
            env: f.env,
            expectedMigrations: f.expectedMigrations,
            signal: new AbortController().signal,
            timeoutMs: 1500,
        }),
        { code: "timeout" },
    );
    assert.equal(
        (await readdir(f.directory)).some(
            (name) =>
                name.startsWith("database-") || name.startsWith(".database-"),
        ),
        false,
    );
});

test("restricted extraction keeps one read-only snapshot, expires readers and reseals without owner reads", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t);
    const candidate = await restoreRecoveryDatabase({
        input: f.input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    });
    let escaped: RecoveryDatabaseReader | undefined;
    const result = await readRecoveryDatabase(
        {
            metadataPath: candidate.metadataPath,
            env: f.env,
            expectedMigrations: f.expectedMigrations,
            signal: new AbortController().signal,
        },
        async (source) => {
            escaped = source;
            assert.deepEqual(source.migrations, f.expectedMigrations);
            const identity = (
                await source.query(
                    "SELECT current_user,session_user,current_setting('transaction_read_only') AS readonly,current_setting('transaction_isolation') AS isolation",
                )
            ).rows[0];
            assert.deepEqual(identity, {
                current_user: candidate.role,
                session_user: candidate.role,
                readonly: "on",
                isolation: "repeatable read",
            });
            assert.deepEqual(
                (
                    await source.query(
                        "SELECT payload FROM stash.restore_payload",
                    )
                ).rows[0].payload,
                f.bytes,
            );
            await assert.rejects(
                source.query("INSERT INTO stash.restore_payload VALUES(2,'a')"),
                { code: "25006" },
            );
            return "copied";
        },
    );
    assert.equal(result, "copied");
    assert.ok(escaped);
    await assert.rejects(escaped.query("SELECT 1"), { code: "read_failed" });
    assert.equal(
        (
            await f.owner.query(
                "SELECT datallowconn FROM pg_database WHERE oid=$1",
                [candidate.databaseOid],
            )
        ).rows[0].datallowconn,
        false,
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT rolcanlogin FROM pg_roles WHERE oid=$1",
                [candidate.roleOid],
            )
        ).rows[0].rolcanlogin,
        false,
    );
    await candidate.dispose();
});

test("cancelled or failed extraction reseals and a second reader cannot interrupt an active snapshot", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t);
    const candidate = await restoreRecoveryDatabase({
        input: f.input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    });
    const options = {
        metadataPath: candidate.metadataPath,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    };
    let entered: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
        entered = resolve;
    });
    const controller = new AbortController();
    let callbackSettled = false;
    const pending = readRecoveryDatabase(
        { ...options, signal: controller.signal },
        async (source) => {
            entered?.();
            // Model cooperative target I/O whose cancellation still takes time to settle.
            await new Promise<void>((resolve) => {
                source.signal.addEventListener(
                    "abort",
                    () => {
                        void delay(50).then(resolve);
                    },
                    { once: true },
                );
            });
            callbackSettled = true;
            return null;
        },
    ).then(
        () => null,
        (error: unknown) => error,
    );
    await started;
    await assert.rejects(
        readRecoveryDatabase(options, async () =>
            assert.fail("Concurrent callback"),
        ),
        { code: "busy" },
    );
    controller.abort(new Error("Sensitive cancellation detail"));
    assert.ok((await pending) instanceof Error);
    assert.equal(
        callbackSettled,
        true,
        "Caller rollback must never race late target writes from its callback",
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT datallowconn FROM pg_database WHERE oid=$1",
                [candidate.databaseOid],
            )
        ).rows[0].datallowconn,
        false,
    );
    await assert.rejects(
        readRecoveryDatabase(options, async () => {
            throw new Error("Sensitive data failure");
        }),
        {
            code: "read_failed",
            message: "Recovery database operation failed (read_failed)",
        },
    );
    // A new callback proves the failed reader released its lock and credential, rather than merely closing its UI state.
    assert.equal(
        await readRecoveryDatabase(
            options,
            async (source) =>
                (await source.query("SELECT 42 AS value")).rows[0].value,
        ),
        42,
    );
    await assert.rejects(
        readRecoveryDatabase({ ...options, timeoutMs: 150 }, async (source) =>
            source.query("SELECT pg_sleep(20)"),
        ),
        { code: "timeout" },
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT datallowconn FROM pg_database WHERE oid=$1",
                [candidate.databaseOid],
            )
        ).rows[0].datallowconn,
        false,
    );
    await candidate.dispose();
});

test("losing the owner control session aborts extraction and repairs sealing through a fresh verified connection", {
    timeout: 30_000,
}, async (t) => {
    const f = await fixture(t);
    const candidate = await restoreRecoveryDatabase({
        input: f.input,
        workingDirectory: f.directory,
        env: f.env,
        expectedMigrations: f.expectedMigrations,
        signal: new AbortController().signal,
    });
    let entered: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
        entered = resolve;
    });
    const result = readRecoveryDatabase(
        {
            metadataPath: candidate.metadataPath,
            env: f.env,
            expectedMigrations: f.expectedMigrations,
            signal: new AbortController().signal,
        },
        async (source) => {
            entered?.();
            return source.query("SELECT pg_sleep(20)");
        },
    ).then(
        () => null,
        (error: unknown) => error,
    );
    await started;
    const control = (
        await f.owner.query(
            "SELECT pid FROM pg_stat_activity WHERE datname=$1 AND application_name='stash-recovery'",
            [f.sourceURL.pathname.slice(1)],
        )
    ).rows;
    assert.equal(control.length, 1);
    await f.owner.query("SELECT pg_terminate_backend($1)", [control[0].pid]);
    const error = await result;
    assert.ok(
        error instanceof Error &&
            "code" in error &&
            error.code === "read_failed",
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT datallowconn FROM pg_database WHERE oid=$1",
                [candidate.databaseOid],
            )
        ).rows[0].datallowconn,
        false,
    );
    assert.equal(
        (
            await f.owner.query(
                "SELECT rolcanlogin FROM pg_roles WHERE oid=$1",
                [candidate.roleOid],
            )
        ).rows[0].rolcanlogin,
        false,
    );
    await candidate.dispose();
});
