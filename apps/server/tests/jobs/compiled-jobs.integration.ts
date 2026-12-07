import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { encode } from "next-auth/jwt";
import pg from "pg";

const EXPECTED_JOB_IDS = [
    "backups",
    "market",
    "merchants",
    "metals",
    "notifications",
    "property-valuations",
    "redbark-drain",
    "redbark-snapshot",
    "stripe",
    "wealth",
];

test("compiled core registers all services and runs domain jobs without providers", {
    timeout: 30_000,
}, async () => {
    assert.ok(process.env.DATABASE_URL);
    const admin = new pg.Client({
        connectionString: process.env.DATABASE_URL,
    });
    const name = `stash_jobs_runtime_${randomBytes(8).toString("hex")}`;
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const database = new pg.Client({ connectionString: url.href });
    const reservation = createServer();
    await new Promise<void>((resolve) =>
        reservation.listen(0, "127.0.0.1", resolve),
    );
    const port = (reservation.address() as AddressInfo).port;
    await new Promise<void>((resolve) => reservation.close(() => resolve()));
    const origin = `http://127.0.0.1:${port}`;
    const secret = randomBytes(32).toString("hex");
    const directory = await mkdtemp(join(tmpdir(), "stash-jobs-runtime-"));
    const child = spawn(
        process.execPath,
        ["--conditions=react-server", "dist/index.js"],
        {
            cwd: new URL("../../", import.meta.url),
            windowsHide: true,
            env: {
                ...process.env,
                DATABASE_URL: url.href,
                MIGRATION_DATABASE_URL: url.href,
                STASH_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
                AUTH_SECRET: secret,
                HOST: "127.0.0.1",
                PORT: String(port),
                STASH_INSTANCE_URL: origin,
                STASH_DATA_DIR: directory,
                STASH_STORAGE_DIR: join(directory, "storage"),
                STASH_REDBARK_API_KEY: "",
                STASH_GOLDAPI_API_KEY: "",
                STASH_OPENAI_API_KEY: "",
                STASH_IS_GOLDAPI_API_ENABLED: "false",
                STASH_IS_STRIPE_API_ENABLED: "false",
                STASH_IS_OPENAI_API_ENABLED: "false",
                STASH_IS_BRANDFETCH_API_ENABLED: "false",
                STASH_IS_NOTIFY_EMAIL_PROVIDER_ENABLED: "false",
                STASH_IS_NOTIFY_SMS_PROVIDER_ENABLED: "false",
                STASH_IS_NOTIFY_WEBPUSH_PROVIDER_ENABLED: "false",
                STASH_IS_NOTIFY_DISCORD_PROVIDER_ENABLED: "false",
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
    const ended = new Promise<number | null>((resolve) =>
        child.once("exit", (code) => resolve(code)),
    );
    const deadline = setTimeout(() => child.kill("SIGKILL"), 25_000);
    try {
        await database.connect();
        let ready = false;
        for (let n = 0; n < 100; n++) {
            try {
                ready = (await fetch(`${origin}/_core/health/ready`)).ok;
            } catch {
                ready = false;
            }
            if (ready) break;
            await delay(50);
        }
        assert.ok(ready, output);
        await database.query(
            "INSERT INTO stash.\"user\"(id,email,username) VALUES('runtime-admin','runtime@example.invalid','runtime-admin')",
        );
        await database.query(
            "INSERT INTO stash.user_role(\"user\",role) VALUES('runtime-admin','admin')",
        );
        const token = await encode({
            secret,
            token: { sub: "runtime-admin" },
        });
        const csrf = "a".repeat(128);
        const headers = {
            cookie: `next-auth.session-token=${token}; csrfToken=${csrf}`,
            origin,
            "x-portal-csrf-token": csrf,
            "content-type": "application/json",
        };
        let jobs: { schedules: { id: string }[] } = { schedules: [] };
        for (let n = 0; n < 50; n++) {
            const response = await fetch(`${origin}/_core/admin/jobs`, {
                headers,
            });
            assert.equal(response.status, 200, output);
            jobs = (await response.json()) as typeof jobs;
            if (jobs.schedules.length) break;
            await delay(50);
        }
        assert.deepEqual(
            jobs.schedules.map(({ id }) => id).sort(),
            EXPECTED_JOB_IDS,
        );

        const domainJobs = jobs.schedules.filter(({ id }) => id !== "backups");

        // Check that compiled Core mounts logo routes behind the live session boundary
        assert.equal(
            (await fetch(`${origin}/_core/logos?domain=example.com`)).status,
            401,
        );
        assert.equal(
            (await fetch(`${origin}/_core/logos?domain=localhost`, { headers }))
                .status,
            400,
        );
        for (const { id } of domainJobs) {
            const response = await fetch(
                `${origin}/_core/admin/jobs/commands`,
                {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        action: "run",
                        jobId: id,
                        requestId: randomUUID(),
                    }),
                },
            );
            assert.equal(response.status, 202, await response.text());
        }
        let runs: { job_id: string; status: string }[] = [];
        for (let n = 0; n < 150; n++) {
            runs = (
                await database.query(
                    "SELECT job_id,status FROM stash.job_run WHERE trigger='manual' ORDER BY job_id",
                )
            ).rows;
            if (
                runs.length === domainJobs.length &&
                runs.every((run) => !["queued", "running"].includes(run.status))
            )
                break;
            await delay(50);
        }
        assert.deepEqual(
            runs.map((run) => run.job_id),
            EXPECTED_JOB_IDS.filter((id) => id !== "backups"),
        );
        assert.ok(
            runs.every((run) =>
                ["completed", "skipped", "busy", "deferred"].includes(
                    run.status,
                ),
            ),
            JSON.stringify({ runs, output }),
        );
        assert.doesNotMatch(
            output,
            /domain_job_failed|job_failed|job_scheduler_unavailable|job_completion_unavailable/,
        );
    } finally {
        child.kill("SIGTERM");
        const code = await ended;
        clearTimeout(deadline);
        await database.end();
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        await admin.end();
        await rm(directory, { recursive: true, force: true });
        if (process.platform !== "win32") assert.equal(code, 0, output);
    }
});
