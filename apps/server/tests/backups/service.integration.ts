import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { authorizeServiceAction } from "@repo/database/administration";
import { createJobStore } from "@repo/database/jobs";
import { closeDatabase } from "@repo/database/transaction";
import { encode } from "next-auth/jwt";
import pg from "pg";

import { readConfig } from "../../src/config.js";
import { createDatabaseDependencies } from "../../src/database.js";
import { jobRoutes } from "../../src/jobs/routes.js";
import { nextOccurrence } from "../../src/jobs/schedule.js";
import { createJobRuntime } from "../../src/jobs/scheduler.js";
import { createAdministratorBoundary } from "../../src/lib/admin.js";
import { buildServer } from "../../src/server.js";
import { createBackgroundServices } from "../../src/services/background.js";
import { assertBackupCommandReady } from "../../src/services/backups/jobs.js";
import type { BackupServiceOptions } from "../../src/services/backups/service.js";
import { createInstanceServices } from "../../src/services/composition.js";
import { serviceRoutes } from "../../src/services/routes.js";

test(
    "signed administration queues a native database backup through maintenance and returns a recoverable encrypted download",
    {
        timeout: 60_000,
    },
    async () => {
        const originalURL = process.env.DATABASE_URL;
        const originalKey = process.env.STASH_ENCRYPTION_KEY;
        assert.ok(
            originalURL,
            "DATABASE_URL is required for an isolated integration database",
        );
        const administrator = new pg.Client({ connectionString: originalURL });
        await administrator.connect();
        const name = `stash_backup_flow_${randomBytes(8).toString("hex")}`;
        const directory = await mkdtemp(join(tmpdir(), "stash-backup-flow-"));
        const url = new URL(originalURL);
        url.pathname = `/${name}`;
        await administrator.query(`CREATE DATABASE "${name}"`);
        process.env.DATABASE_URL = url.href;
        process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
        const env = {
            ...process.env,
            DATABASE_URL: url.href,
            STASH_ENCRYPTION_KEY: process.env.STASH_ENCRYPTION_KEY,
            MIGRATION_DATABASE_URL: url.href,
            STASH_DATA_DIR: directory,
            STASH_STORAGE_DIR: join(directory, "storage"),
            STASH_WEB_DATABASE_APPLICATION_NAME: `stash-web-${randomUUID()}`,
        };
        const dependencies = createDatabaseDependencies(env);
        let snapshot: BackupServiceOptions["snapshot"] = async () => {
            throw new Error("Not initialized");
        };
        let ready = () => false;
        const services = createInstanceServices({
            env,
            postgresVersion: dependencies.postgresVersion,
            snapshot: (operation, signal, context) =>
                snapshot(operation, signal, context),
            health: async () => ready(),
        });
        const store = createJobStore(services.jobs, nextOccurrence);
        const jobs = createJobRuntime({
            store,
            definitions: services.jobs,
            isReady: () => ready(),
            pollMs: 10,
        });
        const background = createBackgroundServices(
            jobs,
            services.monitor,
            services.pro,
        );
        const secret = "backup-flow-integration-auth-secret-at-least-32";
        const origin = "https://stash.example.test",
            csrf = "a".repeat(128);
        const boundary = createAdministratorBoundary({
            secret: () => secret,
            configuredOrigin: async () => origin,
        });
        const controlEvents: string[] = [];
        const app = await buildServer({
            config: readConfig({
                CORE_HEALTH_INTERVAL_MS: "60000",
                CORS_ORIGIN: origin,
            }),
            dependencies,
            background,
            logger: false,
            // Linux process/descendant control is verified separately; this exercises its actual maintenance integration.
            webControl: {
                supported: true,
                pause: async () => {
                    controlEvents.push("pause");
                },
                resume: async () => {
                    controlEvents.push("resume");
                },
                close: () => {},
            },
            admin: {
                authorize: boundary.authorize,
                routes: async (scope) => {
                    await scope.register(
                        jobRoutes(store, boundary.actor, (command) =>
                            assertBackupCommandReady(
                                command,
                                services.backups.settings,
                            ),
                        ),
                    );
                    await scope.register(
                        serviceRoutes({
                            ...services,
                            actor: boundary.actor,
                            authorizeAction: authorizeServiceAction,
                        }),
                    );
                },
            },
        });
        ready = app.ready;
        snapshot = (operation, signal, context) =>
            app.maintenance.snapshot(operation, signal, {
                excludeRunId: context.runId,
            });
        const client = new pg.Client({ connectionString: url.href });
        try {
            app.lifecycle.start();
            for (let attempt = 0; attempt < 500 && !ready(); attempt++)
                await delay(10);
            assert.equal(ready(), true);
            await client.connect();
            await client.query(
                "INSERT INTO stash.\"user\"(id,username,email) VALUES('backup-admin','backup-admin','backup@example.invalid')",
            );
            await client.query(
                "INSERT INTO stash.user_role(\"user\",role) VALUES('backup-admin','admin')",
            );
            await mkdir(env.STASH_STORAGE_DIR, { recursive: true });
            const logo = randomBytes(16 * 1024);
            await writeFile(join(env.STASH_STORAGE_DIR, "logo.webp"), logo);
            background.start();
            await jobs.tick();
            const token = await encode({
                secret,
                token: { sub: "backup-admin" },
            });
            const headers = {
                cookie: `__Secure-next-auth.session-token=${token}; csrfToken=${csrf}`,
                origin,
                "x-portal-csrf-token": csrf,
            };
            const command = {
                action: "run",
                jobId: "backups",
                requestId: randomUUID(),
            };
            const blocked = await app.server.inject({
                method: "POST",
                url: "/_core/admin/jobs/commands",
                headers,
                payload: command,
            });
            assert.equal(blocked.statusCode, 409, blocked.body);
            const recovery = await app.server.inject({
                method: "POST",
                url: "/_core/admin/backups/recovery-key",
                headers,
                payload: {},
            });
            assert.equal(recovery.statusCode, 200, recovery.body);
            const requested = await app.server.inject({
                method: "POST",
                url: "/_core/admin/jobs/commands",
                headers,
                payload: command,
            });
            assert.equal(requested.statusCode, 202, requested.body);
            let result:
                | Awaited<ReturnType<typeof store.read>>["runs"][number]
                | undefined;
            for (let attempt = 0; attempt < 1000; attempt++) {
                result = (await store.read("backup-admin")).runs.find(
                    (run) => run.id === requested.json().runId,
                );
                if (result && !["queued", "running"].includes(result.status))
                    break;
                await delay(10);
            }
            assert.equal(result?.status, "completed", JSON.stringify(result));
            assert.deepEqual(controlEvents, ["pause", "resume"]);
            assert.equal(ready(), true);
            const response = await app.server.inject({
                url: "/_core/admin/backups",
                headers,
            });
            assert.equal(response.statusCode, 200, response.body);
            const backup = response.json().backups[0];
            assert.match(backup.postgresVersion, /^18\./);
            assert.equal(response.body.includes(recovery.json().key), false);
            const download = await app.server.inject({
                url: `/_core/admin/backups/${backup.id}/download`,
                headers,
            });
            assert.equal(download.statusCode, 200);
            assert.equal(download.rawPayload.length, backup.size);
            const restore = await services.backups.prepareRestore(
                backup.id,
                recovery.json().key,
            );
            try {
                assert.deepEqual(
                    await readFile(
                        join(restore.directory, "storage/logo.webp"),
                    ),
                    logo,
                );
                assert.equal(
                    (await readFile(join(restore.directory, "database.dump")))
                        .subarray(0, 5)
                        .toString(),
                    "PGDMP",
                );
                assert.equal(
                    JSON.parse(
                        await readFile(
                            join(restore.directory, "instance.json"),
                            "utf8",
                        ),
                    ).encryptionKey,
                    env.STASH_ENCRYPTION_KEY,
                );
            } finally {
                await restore.dispose();
            }
        } finally {
            await app.server.close();
            await services.close();
            await closeDatabase();
            await client.end();
            process.env.DATABASE_URL = originalURL;
            if (originalKey === undefined)
                delete process.env.STASH_ENCRYPTION_KEY;
            else process.env.STASH_ENCRYPTION_KEY = originalKey;
            await administrator.query(`DROP DATABASE "${name}" WITH (FORCE)`);
            await administrator.end();
            await rm(directory, { recursive: true, force: true });
        }
    },
);
