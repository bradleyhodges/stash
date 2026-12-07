import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import pg from "pg";
import { recordRecoveryCommit } from "../../src/services/recovery/commit.js";
import {
    openRecoveryFiles,
    prepareRecoveryFiles,
} from "../../src/services/recovery/files.js";
import { recoveryFileConfiguration } from "../../src/services/recovery/reconcile.js";

test("compiled core resolves interrupted file commits before reporting ready", {
    timeout: 40_000,
}, async (t) => {
    const databaseUrl = process.env.DATABASE_URL;
    assert.ok(databaseUrl);
    const admin = new pg.Client({ connectionString: databaseUrl });

    // Use the fixture URL directly and keep any inherited database secret file out of Core
    const childEnvironment = { ...process.env };
    delete childEnvironment.STASH_DATABASE_URL_FILE;

    await admin.connect();
    try {
        for (const committed of [false, true])
            await t.test(
                committed
                    ? "committed data keeps restored files"
                    : "uncommitted data rolls files back",
                async () => {
                    const name = `stash_recovery_startup_${randomBytes(8).toString("hex")}`;
                    const base = await mkdtemp(
                        join(tmpdir(), "stash-recovery-startup-"),
                    );
                    let database: pg.Client | undefined;
                    try {
                        await admin.query(`CREATE DATABASE "${name}"`);
                        const url = new URL(databaseUrl);
                        url.pathname = `/${name}`;
                        database = new pg.Client({
                            connectionString: url.href,
                        });
                        await database.connect();
                        await migrateDatabase(database);
                        const env = {
                            DATABASE_URL: url.href,
                            MIGRATION_DATABASE_URL: url.href,
                            STASH_DATA_DIR: join(base, "data"),
                            STASH_STORAGE_DIR: join(base, "data", "storage"),
                        };
                        const config = recoveryFileConfiguration(env);
                        const source = join(base, "source");
                        await mkdir(source);
                        await writeFile(
                            join(source, "image.bin"),
                            Buffer.from([5, 0, 255]),
                        );
                        const files = await prepareRecoveryFiles({
                            ...config,
                            id: randomUUID(),
                            sources: [source, null],
                            signal: AbortSignal.timeout(5000),
                        });
                        await files.install(AbortSignal.timeout(5000));
                        if (committed) {
                            await database.query("BEGIN");
                            await recordRecoveryCommit(database, files.id);
                            await database.query("COMMIT");
                        }
                        const reservation = createServer();
                        await new Promise<void>((resolve) =>
                            reservation.listen(0, "127.0.0.1", resolve),
                        );
                        const port = (reservation.address() as AddressInfo)
                            .port;
                        await new Promise<void>((resolve) =>
                            reservation.close(() => resolve()),
                        );
                        const origin = `http://127.0.0.1:${port}`;
                        const child = spawn(
                            process.execPath,
                            ["--conditions=react-server", "dist/index.js"],
                            {
                                cwd: new URL("../../", import.meta.url),
                                windowsHide: true,
                                env: {
                                    ...childEnvironment,
                                    ...env,
                                    HOST: "127.0.0.1",
                                    PORT: String(port),
                                    STASH_INSTANCE_URL: origin,
                                    AUTH_SECRET:
                                        randomBytes(32).toString("hex"),
                                    STASH_ENCRYPTION_KEY:
                                        randomBytes(32).toString("hex"),
                                    STASH_REDBARK_API_KEY: "",
                                    STASH_GOLDAPI_API_KEY: "",
                                    STASH_OPENAI_API_KEY: "",
                                    STASH_IS_GOLDAPI_API_ENABLED: "false",
                                    STASH_IS_STRIPE_API_ENABLED: "false",
                                    STASH_IS_OPENAI_API_ENABLED: "false",
                                    STASH_IS_BRANDFETCH_API_ENABLED: "false",
                                    STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED:
                                        "false",
                                    STASH_IS_NOTIFY_SMS_PROVIDER_ENABLED:
                                        "false",
                                    STASH_IS_NOTIFY_WEBPUSH_PROVIDER_ENABLED:
                                        "false",
                                    STASH_IS_NOTIFY_DISCORD_PROVIDER_ENABLED:
                                        "false",
                                },
                                stdio: ["ignore", "pipe", "pipe"],
                            },
                        );
                        let output = "";
                        child.stdout.on("data", (chunk) => {
                            output = (output + String(chunk)).slice(-16_384);
                        });
                        child.stderr.on("data", (chunk) => {
                            output = (output + String(chunk)).slice(-16_384);
                        });
                        const exited = new Promise<number | null>((resolve) =>
                            child.once("exit", resolve),
                        );
                        const deadline = setTimeout(
                            () => child.kill("SIGKILL"),
                            15_000,
                        );
                        try {
                            let ready = false;
                            for (let attempt = 0; attempt < 100; attempt++) {
                                try {
                                    ready = (
                                        await fetch(
                                            `${origin}/_core/health/ready`,
                                            {
                                                signal: AbortSignal.timeout(
                                                    1000,
                                                ),
                                            },
                                        )
                                    ).ok;
                                } catch {
                                    ready = false;
                                }
                                if (ready) break;
                                await delay(50);
                            }
                            assert.ok(ready, output);
                            assert.equal(
                                await openRecoveryFiles(config),
                                null,
                                "Ready must imply the recovery journal has resolved",
                            );
                            const image = join(
                                config.roots[0].target,
                                "image.bin",
                            );
                            if (committed)
                                assert.deepEqual(
                                    await readFile(image),
                                    Buffer.from([5, 0, 255]),
                                );
                            else
                                await assert.rejects(readFile(image), {
                                    code: "ENOENT",
                                });
                        } finally {
                            if (child.exitCode === null) child.kill("SIGTERM");
                            await exited;
                            clearTimeout(deadline);
                        }
                    } finally {
                        await database?.end();
                        await admin.query(
                            `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
                        );
                        await rm(base, { recursive: true, force: true });
                    }
                },
            );
    } finally {
        await admin.end();
    }
});
