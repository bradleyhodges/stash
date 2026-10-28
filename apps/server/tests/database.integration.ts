import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { type AddressInfo, createServer } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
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
            8,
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
