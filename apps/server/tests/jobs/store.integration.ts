import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { authorizeServiceAction } from "@repo/database/administration";
import { createJobStore } from "@repo/database/jobs";
import type { JobMetadata } from "@repo/database/jobs/types";
import { migrateDatabase } from "@repo/database/scripts/migrations.mjs";
import {
    closeDatabase,
    inTransaction,
    transactionClient,
} from "@repo/database/transaction";
import pg from "pg";

import { nextOccurrence } from "../../src/jobs/schedule.js";

// A disposable database, never the configured database, owns all schema and fixture changes.
test("durable job commands, dispatch and fencing use real PostgreSQL transactions", async (t) => {
    assert.ok(
        process.env.DATABASE_URL,
        "DATABASE_URL is required to create an isolated test database",
    );
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    const name = `stash_jobs_test_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const migration = new pg.Client({ connectionString: url.href });
    const previousUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url.href;
    process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    try {
        await migration.connect();
        await migrateDatabase(migration);
        const sql = transactionClient();
        const definitions: JobMetadata[] = [
            {
                id: "snapshot",
                group: "redbark",
                label: "Snapshot",
                description: "Fixture",
                schedule: "0 * * * *",
                timezone: "UTC",
                timeoutMs: 1000,
            },
            {
                id: "drain",
                group: "redbark",
                label: "Drain",
                description: "Fixture",
                schedule: "*/5 * * * *",
                timezone: "UTC",
                timeoutMs: 1000,
            },
        ];
        const store = createJobStore(definitions, nextOccurrence);
        await sql`insert into stash."user"(id,email,username) values('admin','job-admin@example.invalid','job-admin'),('member','job-member@example.invalid','job-member')`;
        await sql`insert into stash.user_role("user",role) values('admin','admin')`;
        await store.initialize();
        await t.test(
            "schedule changes survive restart, enforce versions, authorization and validation",
            async () => {
                await assert.rejects(store.read("member"), { status: 403 });
                await assert.rejects(
                    store.command("member", {
                        action: "run",
                        jobId: "snapshot",
                        requestId: randomUUID(),
                    }),
                    { status: 403 },
                );
                const config = {
                    action: "configure" as const,
                    jobId: "snapshot",
                    version: 1,
                    enabled: false,
                    schedule: "0 9 * * *",
                    timezone: "Australia/Perth",
                };
                await assert.rejects(
                    store.command("admin", {
                        ...config,
                        schedule: "* * * * * *",
                    }),
                    { status: 400 },
                );
                await store.command("admin", config);
                await store.initialize();
                const state = await store.read("admin");
                const saved = state.schedules.find(
                    (item) => item.id === "snapshot",
                );
                assert.ok(saved);
                assert.equal(saved.version, 2);
                assert.equal(saved.enabled, false);
                assert.equal(saved.schedule, "0 9 * * *");
                await assert.rejects(store.command("admin", config), {
                    status: 409,
                });
            },
        );
        await t.test(
            "disabled schedules allow deduplicated manual commands and grouped claims cannot overlap",
            async () => {
                const request = {
                    action: "run" as const,
                    jobId: "snapshot",
                    requestId: randomUUID(),
                };
                const results = await Promise.all([
                    store.command("admin", request),
                    store.command("admin", request),
                ]);
                assert.equal(results[0].runId, results[1].runId);
                await assert.rejects(
                    store.command("admin", { ...request, jobId: "drain" }),
                    { status: 409 },
                );
                await store.command("admin", {
                    ...request,
                    jobId: "drain",
                    requestId: randomUUID(),
                });
                const claims = await Promise.all([
                    store.claim(randomUUID(), []),
                    store.claim(randomUUID(), []),
                ]);
                assert.equal(claims.filter(Boolean).length, 1);
                const claim = claims.find(Boolean);
                assert.ok(claim);
                assert.equal((await store.renew(claim)).owned, true);
                assert.equal(
                    await store.finish(
                        { ...claim, token: randomUUID() },
                        { status: "completed", counts: {} },
                    ),
                    false,
                );
                assert.equal(
                    await store.finish(claim, {
                        status: "completed",
                        counts: { processed: 2 },
                    }),
                    true,
                );
                assert.ok(await store.claim(randomUUID(), []));
            },
        );
        await t.test(
            "expired work is interrupted and downtime coalesces to a pending occurrence",
            async () => {
                await sql`update stash.job_lease set expires_at=clock_timestamp()-interval '1 second'`;
                await sql`update stash.job_schedule set enabled=true,next_run_at=clock_timestamp()-interval '2 days' where id in ('snapshot','drain')`;
                await Promise.all([store.dispatch(), store.dispatch()]);
                assert.equal(
                    (
                        await sql`select id from stash.job_run where status='interrupted'`
                    ).length,
                    1,
                );
                assert.equal(
                    (
                        await sql`select id from stash.job_run where trigger='scheduled' and status='queued'`
                    ).length,
                    2,
                );
                await sql`update stash.job_schedule set next_run_at=clock_timestamp()-interval '2 days' where id in ('snapshot','drain')`;
                await store.dispatch();
                assert.equal(
                    (
                        await sql`select id from stash.job_run where trigger='scheduled' and status='queued'`
                    ).length,
                    2,
                );
                assert.equal(
                    (
                        await sql`select id from stash.job_schedule where id in ('snapshot','drain') and next_run_at<=clock_timestamp()`
                    ).length,
                    0,
                );
            },
        );
        await t.test(
            "cancellation is persisted and history is bounded without exposing fencing tokens",
            async () => {
                const claim = await store.claim(randomUUID(), []);
                assert.ok(claim);
                const command = {
                    action: "cancel" as const,
                    runId: claim.id,
                    requestId: randomUUID(),
                };
                await store.command("admin", command);
                await store.command("admin", command);
                assert.deepEqual(await store.renew(claim), {
                    owned: true,
                    cancelRequested: true,
                });
                await store.finish(claim, { status: "cancelled", counts: {} });
                const history = await store.read("admin", { limit: 1 });
                assert.equal(history.runs.length, 1);
                assert.ok(history.nextCursor);
                assert.equal(
                    JSON.stringify(history).includes(claim.token),
                    false,
                );
                assert.notEqual(
                    (
                        await store.read("admin", {
                            limit: 1,
                            cursor: history.nextCursor,
                        })
                    ).runs[0]?.id,
                    history.runs[0]?.id,
                );
                await assert.rejects(store.read("admin", { limit: 101 }), {
                    status: 400,
                });
                await sql`update stash.job_run set finished_at=clock_timestamp()-interval '91 days' where status not in ('queued','running')`;
                await store.prune();
                assert.equal(
                    (
                        await sql`select id from stash.job_run where status not in ('queued','running')`
                    ).length,
                    0,
                );
            },
        );
        await t.test(
            "service authorization shares the audit limit and does not record secrets",
            async () => {
                await sql`delete from stash.application_audit where actor='admin'`;
                await assert.rejects(
                    authorizeServiceAction("member", "pro_activate"),
                    { status: 403 },
                );
                const attempts = await Promise.allSettled(
                    Array.from({ length: 40 }, () =>
                        authorizeServiceAction("admin", "backup_recovery_key"),
                    ),
                );
                assert.equal(
                    attempts.filter((result) => result.status === "fulfilled")
                        .length,
                    30,
                );
                for (const result of attempts)
                    if (result.status === "rejected")
                        assert.equal(result.reason.status, 429);
                const events =
                    await sql`select actor,action,target from stash.application_audit where actor='admin'`;
                assert.equal(events.length, 30);
                assert.ok(
                    events.every(
                        (event) =>
                            event.action === "backup_recovery_key" &&
                            event.target === "instance",
                    ),
                );
                await sql`delete from stash.application_audit where actor='admin'`;
            },
        );
        await t.test(
            "current administrator revocation and shared mutation limits are enforced",
            async () => {
                await sql`insert into stash.application_audit(actor,action) select 'admin','settings' from generate_series(1,30)`;
                await assert.rejects(
                    store.command("admin", {
                        action: "run",
                        jobId: "drain",
                        requestId: randomUUID(),
                    }),
                    { status: 429 },
                );
                await sql`delete from stash.application_audit where actor='admin'`;
                let pending: Promise<unknown> | undefined;
                await inTransaction(async (locked) => {
                    await locked`select singleton from stash.instance_config where singleton for update`;
                    pending = store
                        .command("admin", {
                            action: "run",
                            jobId: "drain",
                            requestId: randomUUID(),
                        })
                        .catch((error: unknown) => error);
                    await locked`delete from stash.user_role where "user"='admin'`;
                });
                const error = await pending;
                assert.ok(
                    error instanceof Error &&
                        "status" in error &&
                        error.status === 403,
                );
                await assert.rejects(store.read("admin"), { status: 403 });
                await assert.rejects(
                    authorizeServiceAction("admin", "pro_activate"),
                    { status: 403 },
                );
            },
        );
        for (const suite of [
            "queues",
            "precious-metals",
            "stripe",
            "notifications",
        ]) {
            await t.test(
                `preserved ${suite} persistence contract`,
                async () => {
                    await promisify(execFile)(
                        process.execPath,
                        [
                            "--import",
                            "tsx",
                            "--conditions=react-server",
                            `tests/${suite}.integration.ts`,
                        ],
                        {
                            cwd: fileURLToPath(
                                new URL(
                                    "../../../../packages/database/",
                                    import.meta.url,
                                ),
                            ),
                            env: { ...process.env, DATABASE_URL: url.href },
                            windowsHide: true,
                            timeout: 20_000,
                        },
                    );
                },
            );
        }
    } finally {
        await closeDatabase();
        await migration.end();
        process.env.DATABASE_URL = previousUrl;
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
    }
});
