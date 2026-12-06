import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import {
    migrateDatabase,
    migrationManifest,
} from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import { writePrivateJson } from "../../src/services/backups/private-files.js";
import { cleanupRecoveryDatabase } from "../../src/services/recovery/database.js";
import {
    cleanupRecoveryTarget,
    createRecoveryTarget,
    readRecoveryTarget,
    withRecoveryTarget,
} from "../../src/services/recovery/target.js";

/** Control connections use a disposable database; all target schemas are also newly created. */
const fixture = async (t: { after(fn: () => Promise<void>): void }) => {
    const configured =
        process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
    assert.ok(configured, "A PostgreSQL 18 owner URL is required");
    const owner = new pg.Client({ connectionString: configured });
    await owner.connect();
    const name = `stash_target_fixture_${randomBytes(10).toString("hex")}`;
    const directory = await mkdtemp(join(tmpdir(), "stash-recovery-target-"));
    await owner.query(`CREATE DATABASE "${name}"`);
    const url = new URL(configured);
    url.pathname = `/${name}`;
    const env = {
        ...process.env,
        MIGRATION_DATABASE_URL: url.href,
        DATABASE_SSL: "false",
    };
    t.after(async () => {
        let clean = false;
        try {
            for (const file of await readdir(directory)) {
                if (/^target-[a-f0-9]+\.json$/.test(file))
                    await cleanupRecoveryTarget({
                        metadataPath: join(directory, file),
                        env,
                    });
            }
            clean = true;
        } finally {
            await owner.query(`DROP DATABASE "${name}" WITH (FORCE)`);
            await owner.end();
            if (clean) await rm(directory, { recursive: true, force: true });
        }
    });
    assert.equal(
        (
            await owner.query(
                "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='stash_app') AS ready",
            )
        ).rows[0].ready,
        true,
    );
    return { owner, env, directory, migrations: await migrationManifest() };
};

test("trusted targets use restricted installed migrations, support copy/upgrade, and expose a sealed read-only reader", async (t) => {
    const f = await fixture(t);
    const target = await createRecoveryTarget({
        workingDirectory: f.directory,
        env: f.env,
        signal: AbortSignal.timeout(30_000),
        migrations: f.migrations.slice(0, 10),
    });
    assert.equal(target.trust, "trusted-schema");
    assert.equal(target.migrations.length, 10);
    const metadata = JSON.parse(await readFile(target.metadataPath, "utf8"));
    assert.equal(metadata.kind, "trusted-target");
    assert.equal("password" in metadata, false);
    const url = new URL(f.env.MIGRATION_DATABASE_URL);
    const clusterAddress = `${url.hostname}:${url.port || "5432"}`;
    assert.equal(
        metadata.cluster,
        createHash("sha512").update(clusterAddress).digest("hex"),
    );
    await withRecoveryTarget(
        {
            metadataPath: target.metadataPath,
            env: f.env,
            signal: AbortSignal.timeout(30_000),
        },
        async ({ client, signal, migrations }) => {
            assert.equal(signal.aborted, false);
            assert.equal(migrations.length, 10);
            const identity = (
                await client.query(
                    "SELECT current_user,session_user,pg_catalog.current_database() AS database",
                )
            ).rows[0];
            assert.equal(identity.current_user, target.role);
            assert.equal(identity.session_user, target.role);
            assert.equal(identity.database, target.database);
            await client.query("BEGIN");
            await client.query(
                `INSERT INTO stash."user"(id,email,username) VALUES('target-owner','target@example.invalid','target-owner')`,
            );
            await client.query("COMMIT");
            await migrateDatabase(client);
        },
    );
    const ready = JSON.parse(await readFile(target.metadataPath, "utf8"));
    await writePrivateJson(target.metadataPath, {
        ...ready,
        cluster: createHash("sha256").update(clusterAddress).digest("hex"),
    });
    await readRecoveryTarget(
        {
            metadataPath: target.metadataPath,
            env: f.env,
            signal: AbortSignal.timeout(30_000),
        },
        async (reader) => {
            assert.deepEqual(reader.migrations, f.migrations);
            assert.equal(
                (await reader.query("SHOW transaction_read_only")).rows[0]
                    .transaction_read_only,
                "on",
            );
            assert.equal(
                (await reader.query('SELECT id FROM stash."user"')).rows[0].id,
                "target-owner",
            );
            assert.equal(
                (
                    await reader.query(
                        "SELECT octet_length(extensions.gen_random_bytes(32)) AS bytes",
                    )
                ).rows[0].bytes,
                32,
            );
        },
    );
    const role = (
        await f.owner.query(
            "SELECT rolcanlogin,rolsuper,rolcreatedb,rolcreaterole,rolinherit,rolreplication,rolbypassrls FROM pg_roles WHERE rolname=$1",
            [target.role],
        )
    ).rows[0];
    assert.ok(Object.values(role).every((value) => value === false));
    assert.equal(
        (
            await f.owner.query(
                "SELECT datallowconn FROM pg_database WHERE datname=$1",
                [target.database],
            )
        ).rows[0].datallowconn,
        false,
    );
    await assert.rejects(
        cleanupRecoveryDatabase({
            metadataPath: target.metadataPath,
            env: f.env,
        }),
        { code: "cleanup_failed" },
    );
    await target.dispose();
    await target.dispose();
});

test("target cancellation waits for callback settlement and cleanup verifies its private identity after restart", async (t) => {
    const f = await fixture(t);
    const target = await createRecoveryTarget({
        workingDirectory: f.directory,
        env: f.env,
        signal: AbortSignal.timeout(30_000),
        migrations: f.migrations,
    });
    const original = await readFile(target.metadataPath, "utf8");
    const cancel = new AbortController();
    let started!: () => void;
    const ready = new Promise<void>((resolve) => {
        started = resolve;
    });
    let settled = false;
    const active = withRecoveryTarget(
        {
            metadataPath: target.metadataPath,
            env: f.env,
            signal: cancel.signal,
        },
        async ({ signal, client }) => {
            await client.query("BEGIN");
            await client.query(
                `INSERT INTO stash."user"(id,email,username) VALUES('rolled-back','rollback@example.invalid','rolled-back')`,
            );
            started();
            await new Promise<void>((resolve) =>
                signal.addEventListener("abort", () => resolve(), {
                    once: true,
                }),
            );
            await delay(50);
            settled = true;
        },
    );
    const failed = assert.rejects(active, { code: "cancelled" });
    await ready;
    await assert.rejects(
        withRecoveryTarget(
            {
                metadataPath: target.metadataPath,
                env: f.env,
                signal: AbortSignal.timeout(5000),
            },
            async () => undefined,
        ),
        { code: "busy" },
    );
    cancel.abort(new Error("sensitive caller reason"));
    await failed;
    assert.equal(settled, true);
    await readRecoveryTarget(
        {
            metadataPath: target.metadataPath,
            env: f.env,
            signal: AbortSignal.timeout(30_000),
        },
        async (reader) => {
            assert.equal(
                (
                    await reader.query(
                        'SELECT count(*)::int AS count FROM stash."user"',
                    )
                ).rows[0].count,
                0,
            );
        },
    );
    const metadata = JSON.parse(original);
    await writePrivateJson(target.metadataPath, {
        ...metadata,
        token: "f".repeat(64),
    });
    await assert.rejects(
        cleanupRecoveryTarget({
            metadataPath: target.metadataPath,
            env: f.env,
        }),
        { code: "cleanup_failed" },
    );
    assert.equal(
        (
            await f.owner.query("SELECT 1 FROM pg_database WHERE datname=$1", [
                target.database,
            ])
        ).rowCount,
        1,
    );
    await writePrivateJson(target.metadataPath, {
        ...metadata,
        databaseOid: null,
        roleOid: null,
    });
    await Promise.all(
        Array.from({ length: 3 }, () =>
            cleanupRecoveryTarget({
                metadataPath: target.metadataPath,
                env: f.env,
            }),
        ),
    );
});

test("targets reject altered migration claims and clean callback failures and finite query deadlines", async (t) => {
    const f = await fixture(t);
    for (const migrations of [
        [],
        [{ ...f.migrations[0], sha256: "a".repeat(64) }],
        f.migrations.slice(1),
    ]) {
        await assert.rejects(
            createRecoveryTarget({
                workingDirectory: f.directory,
                env: f.env,
                signal: AbortSignal.timeout(30_000),
                migrations,
            }),
            { code: "invalid_configuration" },
        );
    }
    assert.deepEqual(await readdir(f.directory), []);
    await assert.rejects(
        createRecoveryTarget({
            workingDirectory: f.directory,
            env: f.env,
            signal: AbortSignal.timeout(30_000),
            timeoutMs: 1,
            migrations: f.migrations,
        }),
        { code: "timeout" },
    );
    assert.deepEqual(await readdir(f.directory), []);
    const target = await createRecoveryTarget({
        workingDirectory: f.directory,
        env: f.env,
        signal: AbortSignal.timeout(30_000),
        migrations: f.migrations,
    });
    await assert.rejects(
        withRecoveryTarget(
            {
                metadataPath: target.metadataPath,
                env: f.env,
                signal: AbortSignal.timeout(30_000),
            },
            async () => {
                throw new Error("secret connection data");
            },
        ),
        {
            code: "target_failed",
            message: "Recovery database operation failed (target_failed)",
        },
    );
    await assert.rejects(
        withRecoveryTarget(
            {
                metadataPath: target.metadataPath,
                env: f.env,
                signal: AbortSignal.timeout(30_000),
                timeoutMs: 150,
            },
            async ({ client }) => {
                await client.query("SELECT pg_sleep(20)");
            },
        ),
        { code: "timeout" },
    );
    await target.dispose();
});
