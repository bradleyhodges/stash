import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import pg from "pg";

import { createDatabaseDependencies } from "../../src/database.js";
import {
    dumpDatabase,
    validateDatabaseDump,
    withDatabaseEnvironment,
} from "../../src/services/backups/database.js";
import { runBackupProcess } from "../../src/services/backups/process.js";

test("a native PostgreSQL custom dump restores the complete migrated schema and data", {
    timeout: 60_000,
}, async () => {
    assert.ok(
        process.env.DATABASE_URL,
        "DATABASE_URL required for isolated backup integration",
    );
    const administrator = new pg.Client({
        connectionString: process.env.DATABASE_URL,
    });
    await administrator.connect();
    const suffix = randomBytes(8).toString("hex");
    const names = [
        `stash_backup_source_${suffix}`,
        `stash_backup_restore_${suffix}`,
    ];
    const created: string[] = [];
    const runtimeRole = `stash_backup_runtime_${suffix}`;
    const runtimePassword = randomBytes(32).toString("hex");
    let roleCreated = false;
    const root = await mkdtemp(join(tmpdir(), "stash-pgdump-"));
    const sourceURL = new URL(process.env.DATABASE_URL);
    sourceURL.pathname = `/${names[0]}`;
    const restoreURL = new URL(process.env.DATABASE_URL);
    restoreURL.pathname = `/${names[1]}`;
    const dependencies = createDatabaseDependencies({
        ...process.env,
        DATABASE_URL: sourceURL.href,
        MIGRATION_DATABASE_URL: sourceURL.href,
    });
    let source: pg.Client | undefined;
    let restored: pg.Client | undefined;
    try {
        for (const name of names) {
            await administrator.query(`CREATE DATABASE "${name}"`);
            created.push(name);
        }
        await dependencies.migrate(new AbortController().signal);
        source = new pg.Client({ connectionString: sourceURL.href });
        await source.connect();
        await source.query(
            "CREATE TABLE stash.backup_fixture (id integer primary key, payload bytea not null)",
        );
        const bytes = randomBytes(128 * 1024);
        await source.query("INSERT INTO stash.backup_fixture VALUES (1,$1)", [
            bytes,
        ]);
        // Match production's restricted login: backups must not inherit its row visibility.
        await administrator.query(
            `CREATE ROLE "${runtimeRole}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD '${runtimePassword}'`,
        );
        roleCreated = true;
        await administrator.query(`GRANT stash_app TO "${runtimeRole}"`);
        await source.query(
            "ALTER TABLE stash.backup_fixture ENABLE ROW LEVEL SECURITY; GRANT SELECT ON stash.backup_fixture TO stash_app",
        );
        const runtimeURL = new URL(sourceURL);
        runtimeURL.username = runtimeRole;
        runtimeURL.password = runtimePassword;
        const output = join(root, "database.dump");
        const env: Record<string, string | undefined> = {
            ...process.env,
            DATABASE_URL: runtimeURL.href,
            MIGRATION_DATABASE_URL: sourceURL.href,
            DATABASE_SSL: "false",
        };
        // Without the separately configured owner connection, a full backup must fail closed.
        await assert.rejects(
            dumpDatabase({
                workingDirectory: root,
                output: join(root, "restricted.dump"),
                env: { ...env, MIGRATION_DATABASE_URL: undefined },
            }),
            /Backup database operation failed/,
        );
        const result = await dumpDatabase({
            workingDirectory: root,
            output,
            env,
        });
        assert.equal(result.hasWarnings, false);
        const dump = await readFile(output);
        assert.equal(dump.subarray(0, 5).toString(), "PGDMP");
        await validateDatabaseDump({
            workingDirectory: root,
            input: output,
            env,
        });
        await withDatabaseEnvironment(
            {
                workingDirectory: root,
                env: { ...env, DATABASE_URL: restoreURL.href },
            },
            async (childEnv, passwordDescriptor) => {
                await runBackupProcess({
                    executable: env.STASH_PG_RESTORE_PATH ?? "pg_restore",
                    args: [
                        "--format=custom",
                        "--no-owner",
                        "--no-acl",
                        "--single-transaction",
                        "--no-password",
                        `--dbname=${childEnv.PGDATABASE}`,
                        output,
                    ],
                    env: childEnv,
                    passwordDescriptor,
                    timeoutMs: 30_000,
                });
            },
        );
        restored = new pg.Client({ connectionString: restoreURL.href });
        await restored.connect();
        assert.deepEqual(
            (
                await restored.query(
                    "SELECT payload FROM stash.backup_fixture WHERE id=1",
                )
            ).rows[0].payload,
            bytes,
        );
        const migrations = await source.query(
            "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
        );
        assert.deepEqual(
            (
                await restored.query(
                    "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
                )
            ).rows,
            migrations.rows,
        );
        const broken = join(root, "truncated.dump");
        await writeFile(broken, dump.subarray(0, Math.floor(dump.length / 2)));
        await assert.rejects(
            validateDatabaseDump({
                workingDirectory: root,
                input: broken,
                env,
            }),
        );
    } finally {
        await source?.end();
        await restored?.end();
        await dependencies.close();
        for (const name of created)
            await administrator.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        if (roleCreated)
            await administrator.query(`DROP ROLE "${runtimeRole}"`);
        await administrator.end();
        await rm(root, { recursive: true, force: true });
    }
});
