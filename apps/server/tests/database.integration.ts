import assert from "node:assert/strict";
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { migrationManifest } from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import { createDatabaseDependencies } from "../src/database.js";

test("core migrates an isolated PostgreSQL database and reads first-admin state", async () => {
    assert.ok(
        process.env.DATABASE_URL,
        "DATABASE_URL is required for isolated database integration",
    );
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    const name = `stash_core_test_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const dependencies = createDatabaseDependencies({
        ...process.env,
        DATABASE_URL: url.href,
        MIGRATION_DATABASE_URL: url.href,
    });
    const signal = new AbortController().signal;
    let client: pg.Client | undefined;
    let child: ChildProcess | undefined;
    try {
        await dependencies.probe(signal);
        await assert.rejects(dependencies.hasAdministrator(signal));
        const reservation = createServer();
        await new Promise<void>((resolve) =>
            reservation.listen(0, "127.0.0.1", resolve),
        );
        const port = (reservation.address() as AddressInfo).port;
        await new Promise<void>((resolve) =>
            reservation.close(() => resolve()),
        );
        child = spawn(
            process.execPath,
            ["--conditions=react-server", "dist/index.js"],
            {
                cwd: new URL("../", import.meta.url),
                windowsHide: true,
                env: {
                    ...process.env,
                    DATABASE_URL: url.href,
                    MIGRATION_DATABASE_URL: url.href,
                    HOST: "127.0.0.1",
                    PORT: String(port),
                },
                stdio: "ignore",
            },
        );
        let ready = false;
        for (let attempt = 0; attempt < 100; attempt++) {
            try {
                ready = (
                    await fetch(`http://127.0.0.1:${port}/_core/health/ready`)
                ).ok;
            } catch {
                ready = false;
            }
            if (ready) break;
            await delay(50);
        }
        assert.ok(
            ready,
            "Built core must bootstrap using its packaged migration assets",
        );
        await dependencies.migrate(signal);
        assert.equal(await dependencies.hasAdministrator(signal), false);
        client = new pg.Client({ connectionString: url.href });
        await client.connect();
        const result = await client.query<{ id: string }>(
            "INSERT INTO stash.\"user\" (id, username, email, password) VALUES (stash.generate_ulid(), 'coretest', 'core@example.test', 'test-only') RETURNING id",
        );
        await client.query(
            "INSERT INTO stash.user_role (\"user\", role) VALUES ($1, 'admin')",
            [result.rows[0]?.id],
        );
        assert.equal(await dependencies.hasAdministrator(signal), true);
        assert.equal(
            (
                await client.query(
                    "SELECT count(*)::int AS count FROM stash.schema_migration",
                )
            ).rows[0].count,
            (await migrationManifest()).length,
        );
    } finally {
        if (child && child.exitCode === null) {
            const ended = new Promise<void>((resolve) =>
                child?.once("exit", () => resolve()),
            );
            child.kill("SIGTERM");
            await ended;
        }
        await dependencies.close();
        await client?.end();
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});

test("packaged migrations upgrade saved and legacy credentials using only compiled runtime modules", async () => {
    assert.ok(process.env.DATABASE_URL);
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    const name = `stash_core_credentials_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const client = new pg.Client({ connectionString: url.href });
    const encryptionKey = randomBytes(32).toString("hex");
    const legacyKey = randomBytes(32);
    try {
        await client.connect();
        await client.query("BEGIN");
        await client.query(
            await readFile(
                new URL(
                    "../../../packages/database/drizzle/bootstrap/schema.sql",
                    import.meta.url,
                ),
                "utf8",
            ),
        );
        await client.query(
            "CREATE TABLE stash.schema_migration(name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
        );
        for (const migration of [
            "0001-local-postgres.sql",
            "0002-instance-defaults.sql",
        ]) {
            const source = (
                await readFile(
                    new URL(
                        `../../../packages/database/drizzle/bootstrap/${migration}`,
                        import.meta.url,
                    ),
                    "utf8",
                )
            ).replace(/\r\n/g, "\n");
            await client.query(source);
            await client.query(
                "INSERT INTO stash.schema_migration(name,sha256) VALUES($1,$2)",
                [migration, createHash("sha256").update(source).digest("hex")],
            );
        }
        const schema = await readFile(
            new URL(
                "../../../packages/database/drizzle/bootstrap/0003-instance-config.sql",
                import.meta.url,
            ),
            "utf8",
        );
        await client.query(
            schema.split("ALTER TABLE stash.instance_config")[0] ?? "",
        );
        await client.query(
            "INSERT INTO stash.instance_config(singleton,stash_api_key) VALUES(true,'synthetic-saved-key')",
        );
        const nonce = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", legacyKey, nonce);
        cipher.setAAD(
            Buffer.from("stash:notifications:application:resendToken"),
        );
        const ciphertext = Buffer.concat([
            cipher.update("synthetic-legacy-key", "utf8"),
            cipher.final(),
        ]);
        const envelope = `v1:${Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString("base64")}`;
        await client.query("UPDATE stash.application_settings SET secrets=$1", [
            { resendToken: envelope },
        ]);
        await client.query("COMMIT");
        await promisify(execFile)(
            process.execPath,
            [
                "--conditions=react-server",
                fileURLToPath(
                    new URL(
                        "./fixtures/migrate-saved-credentials.mjs",
                        import.meta.url,
                    ),
                ),
            ],
            {
                windowsHide: true,
                timeout: 15_000,
                env: {
                    ...process.env,
                    DATABASE_URL: url.href,
                    STASH_ENCRYPTION_KEY: encryptionKey,
                    STASH_INTEGRATION_ENCRYPTION_KEY:
                        legacyKey.toString("base64"),
                },
            },
        );
    } finally {
        await client.end();
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});

test("setup admission limits leave database probe capacity available", async () => {
    assert.ok(process.env.DATABASE_URL);
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    const name = `stash_core_capacity_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const client = new pg.Client({ connectionString: url.href });
    const dependencies = createDatabaseDependencies({
        ...process.env,
        DATABASE_URL: url.href,
        MIGRATION_DATABASE_URL: url.href,
    });
    const signal = new AbortController().signal;
    try {
        await dependencies.migrate(signal);
        await client.connect();
        await client.query("BEGIN");
        await client.query(
            "LOCK TABLE stash.user_role IN ACCESS EXCLUSIVE MODE",
        );
        const reads = Promise.allSettled(
            Array.from({ length: 20 }, () =>
                dependencies.hasAdministrator(signal),
            ),
        );
        try {
            await dependencies.probe(signal);
            await assert.rejects(dependencies.hasAdministrator(signal), {
                code: "CORE_DATABASE_BUSY",
            });
        } finally {
            await client.query("ROLLBACK");
            const results = await reads;
            assert.ok(results.every((result) => result.status === "fulfilled"));
        }
    } finally {
        await dependencies.close();
        await client.end();
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
