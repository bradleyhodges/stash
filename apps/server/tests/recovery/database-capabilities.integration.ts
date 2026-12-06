import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

import pg from "pg";

import { restoreRecoveryDatabase } from "../../src/services/recovery/database.js";

const execute = promisify(execFile);

test("servers enabling prepared transactions are refused before creating restore resources", {
    timeout: 90_000,
}, async () => {
    const suffix = randomBytes(10).toString("hex");
    const container = `stash-recovery-capability-${suffix}`;
    const database = `stash_recovery_fixture_${suffix}`;
    const password = randomBytes(32).toString("hex");
    const directory = await mkdtemp(
        join(tmpdir(), "stash-recovery-capability-"),
    );
    let started = false;
    let client: pg.Client | undefined;
    try {
        await execute(
            "docker",
            [
                "run",
                "--detach",
                "--rm",
                "--name",
                container,
                "--env",
                "POSTGRES_PASSWORD",
                "--publish",
                "127.0.0.1::5432",
                "postgres:18-bookworm",
                "-c",
                "max_prepared_transactions=1",
            ],
            {
                env: { ...process.env, POSTGRES_PASSWORD: password },
                timeout: 30_000,
                windowsHide: true,
            },
        );
        started = true;
        const port = (
            await execute("docker", ["port", container, "5432/tcp"], {
                timeout: 10_000,
                windowsHide: true,
            })
        ).stdout.trim();
        assert.match(port, /^127\.0\.0\.1:\d+$/);
        const url = new URL(`postgres://postgres:${password}@${port}/postgres`);
        const deadline = Date.now() + 30_000;
        while (Date.now() < deadline) {
            const attempt = new pg.Client({
                connectionString: url.href,
                connectionTimeoutMillis: 1000,
            });
            try {
                await attempt.connect();
                client = attempt;
                break;
            } catch {
                await attempt.end();
                await delay(100);
            }
        }
        assert.ok(client, "Disposable PostgreSQL did not start");
        assert.equal(
            (await client.query("show max_prepared_transactions")).rows[0]
                .max_prepared_transactions,
            "1",
        );
        await client.query(`CREATE DATABASE "${database}"`);
        url.pathname = `/${database}`;
        const input = join(directory, "database.dump");
        await writeFile(input, "PGDMP-preflight-must-run-before-restore");
        await assert.rejects(
            restoreRecoveryDatabase({
                input,
                workingDirectory: directory,
                env: {
                    ...process.env,
                    MIGRATION_DATABASE_URL: url.href,
                    DATABASE_SSL: "false",
                },
                expectedMigrations: [
                    {
                        name: "0001-local-postgres.sql",
                        sha512: "a".repeat(128),
                        sha256: "a".repeat(64),
                    },
                ],
                signal: new AbortController().signal,
            }),
            { code: "invalid_configuration" },
        );
        assert.equal(
            (
                await client.query(
                    "SELECT oid FROM pg_database WHERE datname LIKE 'stash_restore_%'",
                )
            ).rowCount,
            0,
        );
        assert.equal(
            (
                await client.query(
                    "SELECT oid FROM pg_roles WHERE rolname LIKE 'stash_restore_role_%'",
                )
            ).rowCount,
            0,
        );
        assert.deepEqual(await readdir(directory), ["database.dump"]);
    } finally {
        await client?.end();
        if (started)
            await execute("docker", ["rm", "--force", container], {
                timeout: 15_000,
                windowsHide: true,
            });
        await rm(directory, { recursive: true, force: true });
    }
});
