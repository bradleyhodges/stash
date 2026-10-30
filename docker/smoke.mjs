import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const repository = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(
    new URL("../apps/server/package.json", import.meta.url),
);
const { encode } = require("next-auth/jwt");

/** Reserve an available host port without changing any existing development listener. */
const availablePort = async () => {
    const server = createServer();
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const port = server.address().port;
    await new Promise((done, fail) =>
        server.close((error) => (error ? fail(error) : done())),
    );
    return port;
};

/** Run the published compose topology with disposable names, volumes and synthetic credentials. */
const smoke = async (image) => {
    if (!image || !/^[a-zA-Z0-9][a-zA-Z0-9/_.:@-]+$/.test(image))
        throw new Error(
            "Supply a locally built image, for example: node docker/smoke.mjs stash:october-platform",
        );

    const project = `stash-smoke-${randomBytes(6).toString("hex")}`;
    const directory = await mkdtemp(join(tmpdir(), `${project}-`));
    const port = await availablePort();
    const origin = `http://127.0.0.1:${port}`;
    const secrets = Array.from({ length: 4 }, () =>
        randomBytes(32).toString("hex"),
    );
    const environment = {
        ...process.env,
        STASH_ENCRYPTION_KEY: secrets[0],
        AUTH_SECRET: secrets[1],
        PG_PASSWORD: secrets[2],
        DB_PASSWORD: secrets[3],
        STASH_WEB_PORT: String(port),
        STASH_INSTANCE_URL: origin,
        CORS_ORIGIN: "",
        TRUST_PROXY: "",
    };
    const override = join(directory, "override.json");
    await writeFile(
        override,
        JSON.stringify({
            services: {
                stash: {
                    image,
                    pull_policy: "never",
                    container_name: `${project}-app`,
                },
                postgres: { container_name: `${project}-db` },
            },
        }),
    );
    const arguments_ = [
        "compose",
        "--project-name",
        project,
        "--file",
        resolve(repository, "docker-compose.yaml"),
        "--file",
        override,
    ];

    /** Capture command output for assertions, redacting every synthetic secret on failure. */
    const compose = async (...args) => {
        try {
            return (
                await execute("docker", [...arguments_, ...args], {
                    cwd: repository,
                    env: environment,
                    windowsHide: true,
                    timeout: 180_000,
                    maxBuffer: 2 * 1024 * 1024,
                })
            ).stdout.trim();
        } catch (error) {
            let message = `${error.stdout ?? ""}\n${error.stderr ?? ""}`;
            for (const secret of secrets)
                message = message.replaceAll(secret, "[redacted]");
            throw new Error(
                `Disposable Docker check failed: ${message.slice(-12000)}`,
            );
        }
    };
    const sql = (statement) =>
        compose(
            "exec",
            "-T",
            "postgres",
            "psql",
            "-X",
            "-U",
            "stash_admin",
            "-d",
            "stash",
            "-At",
            "-v",
            "ON_ERROR_STOP=1",
            "-c",
            statement,
        );
    const get = (path, options = {}) =>
        fetch(`${origin}${path}`, {
            ...options,
            redirect: "manual",
            signal: AbortSignal.timeout(15_000),
        });

    try {
        await compose("config", "--quiet");
        console.log("Starting disposable app and PostgreSQL containers");
        await compose("up", "--detach", "--wait", "--wait-timeout", "120");
        assert.equal(await compose("exec", "-T", "stash", "id", "-u"), "1000");
        assert.match(
            await compose("exec", "-T", "stash", "pg_dump", "--version"),
            /18\./,
        );
        assert.equal(
            await sql(
                "select rolsuper or rolcreatedb or rolcreaterole or rolbypassrls from pg_roles where rolname='stash_runtime'",
            ),
            "f",
        );
        const migrations = await sql(
            "select name || ':' || sha256 from stash.schema_migration order by name",
        );
        assert.ok(migrations.includes("0012"));

        const statusResponse = await get("/_core/setup/status");
        assert.equal(statusResponse.status, 200);
        const setup = await statusResponse.json();
        assert.equal(setup.configured, false);
        assert.equal(typeof setup.csrfToken, "string");
        assert.equal((await get("/auth")).status, 200);
        assert.equal((await get("/_core/admin/jobs")).status, 401);
        assert.equal(
            (await get("/_core/logos?domain=example.com")).status,
            401,
        );
        console.log(
            "Migrations, restricted runtime role, first-run UI and route boundaries passed",
        );

        // Seed only this disposable database; provider credentials are never used for the smoke test.
        await sql(
            `insert into stash."user"(id,email,username) values('smoke-admin','smoke@example.invalid','smoke-admin'); insert into stash.user_role("user",role) values('smoke-admin','admin')`,
        );
        const token = await encode({
            secret: secrets[1],
            token: { sub: "smoke-admin" },
        });
        const csrf = randomBytes(64).toString("hex");
        const headers = {
            cookie: `next-auth.session-token=${token}; csrfToken=${csrf}`,
            origin,
            "x-portal-csrf-token": csrf,
            "content-type": "application/json",
        };
        const recoveryResponse = await get(
            "/_core/admin/backups/recovery-key",
            { method: "POST", headers, body: "{}" },
        );
        assert.equal(
            recoveryResponse.status,
            200,
            "Recovery-key generation failed",
        );
        const recovery = await recoveryResponse.json();
        assert.match(recovery.key, /^[a-f0-9]{64}$/);
        const request = await get("/_core/admin/jobs/commands", {
            method: "POST",
            headers,
            body: JSON.stringify({
                action: "run",
                jobId: "backups",
                requestId: randomUUID(),
            }),
        });
        assert.equal(request.status, 202, "Backup command could not be queued");
        const { runId } = await request.json();
        assert.match(runId, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);

        let runStatus;
        for (let attempt = 0; attempt < 120; attempt++) {
            runStatus = await sql(
                `select status from stash.job_run where id='${runId}'`,
            );
            if (!["queued", "running"].includes(runStatus)) break;
            await delay(500);
        }
        assert.equal(
            runStatus,
            "completed",
            "Native backup through the supervised maintenance barrier failed",
        );
        const backupResponse = await get("/_core/admin/backups", { headers });
        assert.equal(backupResponse.status, 200);
        const { backups } = await backupResponse.json();
        assert.equal(backups.length, 1);
        const download = await get(
            `/_core/admin/backups/${backups[0].id}/download`,
            { headers },
        );
        assert.equal(download.status, 200);
        const bytes = Buffer.from(await download.arrayBuffer());
        assert.equal(bytes.subarray(0, 8).toString(), "STASHBK1");
        assert.equal(bytes.length, backups[0].size);
        assert.equal(
            createHash("sha256").update(bytes).digest("hex"),
            backups[0].sha256,
        );
        assert.equal(
            (await get("/auth")).status,
            200,
            "Next did not resume after maintenance",
        );
        console.log(
            "Encrypted native backup, authenticated download and supervised web restart passed",
        );

        await compose("restart", "stash");
        await compose("up", "--detach", "--wait", "--wait-timeout", "120");
        assert.equal(
            await sql(
                "select name || ':' || sha256 from stash.schema_migration order by name",
            ),
            migrations,
        );
        assert.equal(
            (await (await get("/_core/setup/status")).json()).configured,
            true,
        );
        const after = await (
            await get("/_core/admin/backups", { headers })
        ).json();
        assert.equal(after.backups[0].id, backups[0].id);
        console.log(
            "Container restart preserved the database, migration checksums, credentials and local archive",
        );
    } finally {
        // The generated project is the only cleanup target; existing stacks and volumes are never addressed.
        try {
            await compose(
                "down",
                "--volumes",
                "--remove-orphans",
                "--timeout",
                "30",
            );
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    }
};

await smoke(process.argv[2]);
