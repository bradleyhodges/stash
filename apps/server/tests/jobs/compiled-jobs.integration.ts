import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { encode } from "next-auth/jwt";
import pg from "pg";

const EXPECTED_JOB_IDS = [
    "backups",
    "market",
    "merchant-catalogue",
    "merchant-contributions",
    "merchants",
    "metals",
    "notifications",
    "property-valuations",
    "redbark-drain",
    "redbark-snapshot",
    "stripe",
    "transaction-matching",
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

    // Run outside the checkout so Core cannot reload local overrides from apps/server/.env
    const entrypoint = fileURLToPath(
        new URL("../../dist/index.js", import.meta.url),
    );
    const child = spawn(
        process.execPath,
        ["--conditions=react-server", entrypoint],
        {
            cwd: directory,
            windowsHide: true,
            env: {
                ...process.env,
                // Let the database control both contribution states regardless of the parent environment
                STASH_MERCHANT_CONTRIBUTIONS_ENABLED: undefined,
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
        let jobs: {
            schedules: {
                id: string;
                enabled: boolean;
                schedule: string;
                version: number;
            }[];
        } = { schedules: [] };
        for (let n = 0; n < 50; n++) {
            const response = await fetch(`${origin}/_core/admin/jobs`, {
                headers,
            });
            assert.equal(response.status, 200, output);
            jobs = (await response.json()) as typeof jobs;
            if (jobs.schedules.length === EXPECTED_JOB_IDS.length) break;
            await delay(50);
        }
        assert.deepEqual(
            jobs.schedules.map(({ id }) => id).sort(),
            EXPECTED_JOB_IDS,
        );

        const domainJobs = jobs.schedules.filter(({ id }) => id !== "backups");
        const matching = jobs.schedules.find(
            ({ id }) => id === "transaction-matching",
        );
        assert.ok(matching?.enabled);
        assert.equal(matching.schedule, "*/5 * * * *");

        const configured = await fetch(`${origin}/_core/admin/jobs/commands`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                action: "configure",
                jobId: matching.id,
                enabled: false,
                version: matching.version,
                schedule: "*/7 * * * *",
                timezone: "Australia/Perth",
            }),
        });
        assert.equal(configured.status, 200, await configured.text());
        const saved = await database.query(
            "SELECT enabled,schedule,timezone FROM stash.job_schedule WHERE id=$1",
            [matching.id],
        );
        assert.deepEqual(saved.rows, [
            {
                enabled: false,
                schedule: "*/7 * * * *",
                timezone: "Australia/Perth",
            },
        ]);

        const connection = (
            await database.query<{ id: string }>(`
            INSERT INTO stash.user_redbark("user",remote_id) VALUES ('runtime-admin','runtime-bank') RETURNING id
        `)
        ).rows[0];
        const account = (
            await database.query<{ id: string }>(
                `
            INSERT INTO stash.redbark_account(user_redbark_id,remote_id,"user",name,currency)
            VALUES ($1,'runtime-loan','runtime-admin','Home loan','AUD') RETURNING id
        `,
                [connection.id],
            )
        ).rows[0];
        const budget = (
            await database.query<{ id: string }>(`
            INSERT INTO stash.budget("user",name,direction,amount,currency,frequency,next_due)
            VALUES ('runtime-admin','Mortgage','expense',860.72,'AUD','month','2026-12-08') RETURNING id
        `)
        ).rows[0];

        /** Imports a booked credit through the same PostgreSQL projection as the bank sync. */
        const importPayment = async (
            id: string,
            cents: number,
        ): Promise<void> => {
            await database.query(
                `
                INSERT INTO stash.redbark_resource(source_account_id,kind,scope_id,resource_id,payload,seen_cycle)
                VALUES ('runtime-bank','transaction','runtime-loan',$1,$2,gen_random_uuid())
            `,
                [
                    id,
                    {
                        id,
                        account: "runtime-loan",
                        date: "2026-12-08",
                        status: "posted",
                        amount: { amount: cents, currency: "AUD" },
                        description: "Mortgage payment",
                    },
                ],
            );
        };
        await importPayment("runtime-mortgage-payment", 86072);
        const rule = (
            await database.query<{ id: string }>(
                `
            INSERT INTO stash.budget_matching_rule("user",source_key,name,currency,conditions)
            VALUES ('runtime-admin',$1,'Mortgage','AUD',$2) RETURNING id
        `,
                [
                    `budget:${budget.id}`,
                    {
                        merchantId: null,
                        merchantName: null,
                        amount: null,
                        amountTolerance: 0,
                        intervalDays: null,
                        intervalToleranceDays: 0,
                        descriptionKeywords: [],
                        toAccountIds: [account.id],
                    },
                ],
            )
        ).rows[0];

        /** Waits for the scheduler to finish a new committed rule-change run. */
        const waitForRuleChange = async (after = ""): Promise<string> => {
            for (let n = 0; n < 100; n++) {
                const {
                    rows: [run],
                } = await database.query<{ id: string; status: string }>(
                    `
                    SELECT id,status FROM stash.job_run
                    WHERE job_id=$1 AND trigger='rule_change' AND id<>$2
                    ORDER BY id DESC LIMIT 1
                `,
                    [matching.id, after],
                );
                if (run && !["queued", "running"].includes(run.status)) {
                    assert.equal(run.status, "completed", output);

                    return run.id;
                }
                await delay(50);
            }

            assert.fail(`No completed rule-change run\n${output}`);
        };
        const ruleRun = await waitForRuleChange();
        assert.deepEqual(
            (
                await database.query(
                    "SELECT amount::float8 as amount FROM stash.bill_payment_match WHERE rule_id=$1",
                    [rule.id],
                )
            ).rows,
            [{ amount: 860.72 }],
        );

        // With the schedule disabled, the manual run will pick up the next import.
        await importPayment("runtime-extra-mortgage-payment", 33000);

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
        /** Request a manual run using the same endpoint as Application settings. */
        const runJob = async (id: string): Promise<void> => {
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
        };
        for (const { id } of domainJobs) await runJob(id);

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
        // An unlicensed instance can drain consented reports with the default settings
        assert.equal(
            runs.find((run) => run.job_id === "merchant-contributions")?.status,
            "completed",
        );
        assert.ok(
            runs.every((run) =>
                ["completed", "skipped", "busy", "deferred"].includes(
                    run.status,
                ),
            ),
            JSON.stringify({ runs, output }),
        );

        // A switch changed by the web app must stop core without a restart or a schedule edit
        await database.query(
            "UPDATE stash.instance_config SET merchant_contributions_enabled=false",
        );
        await runJob("merchant-contributions");
        let status: string | undefined;
        for (let attempt = 0; attempt < 100; attempt++) {
            const { rows } = await database.query<{ status: string }>(
                `SELECT status FROM stash.job_run
                 WHERE job_id='merchant-contributions' AND trigger='manual'
                 ORDER BY id DESC`,
            );
            if (
                rows.length === 2 &&
                !["queued", "running"].includes(rows[0].status)
            ) {
                status = rows[0].status;
                break;
            }
            await delay(50);
        }
        assert.equal(status, "skipped", output);

        assert.deepEqual(
            (
                await database.query(
                    "SELECT amount::float8 as amount FROM stash.bill_payment_match WHERE rule_id=$1 ORDER BY amount",
                    [rule.id],
                )
            ).rows,
            [{ amount: 330 }, { amount: 860.72 }],
        );
        await database.query(
            "DELETE FROM stash.budget_matching_rule WHERE id=$1",
            [rule.id],
        );
        await waitForRuleChange(ruleRun);
        assert.equal(
            (
                await database.query(
                    "SELECT 1 FROM stash.bill_payment_match WHERE rule_id=$1",
                    [rule.id],
                )
            ).rowCount,
            0,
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
