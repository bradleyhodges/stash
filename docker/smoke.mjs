import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID, scrypt } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
    createRecoveryKeyRecipient,
    credentialRecipient,
    recoveryStartRecipient,
    sealCredentials,
    sealRecoveryStart,
} from "../packages/shared/src/recovery-key-transport.ts";

const execute = promisify(execFile);
const passwordHash = async (password) => {
    const salt = randomBytes(16).toString("hex");
    const value = await promisify(scrypt)(password, salt, 64);
    return `${salt}:${value.toString("hex")}`;
};
const responseCookies = (response) =>
    response.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; ");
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

/** Require post-quantum key exchange and authenticate PostgreSQL with an ML-DSA-87 chain. */
const postQuantumPostgres = async (image, directory) => {
    await execute(
        "docker",
        [
            "run",
            "--rm",
            "--user",
            "0:0",
            "--entrypoint",
            "sh",
            "--mount",
            `type=bind,source=${directory},target=/fixture`,
            image,
            "-ec",
            String.raw`
                umask 077
                cd /fixture
                openssl req -x509 -newkey ML-DSA-87 -noenc -days 2 -subj '/CN=Stash smoke CA' \
                    -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign' \
                    -keyout ca.key -out ca.crt
                openssl req -new -newkey ML-DSA-87 -noenc -subj /CN=postgres \
                    -addext 'subjectAltName=DNS:postgres' -addext 'extendedKeyUsage=serverAuth' \
                    -keyout server.key -out server.csr
                openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -days 2 \
                    -copy_extensions copy -out server.crt
                openssl verify -CAfile ca.crt -verify_hostname postgres server.crt
                chmod 0644 ca.crt server.crt
                rm ca.key server.csr
            `,
        ],
        { timeout: 30_000, windowsHide: true },
    );
    await writeFile(
        join(directory, "pg_hba.conf"),
        "local all all trust\nhostssl all all all scram-sha-256\n",
    );

    return {
        client: {
            DATABASE_SSL: "true",
            DATABASE_SSL_CA: await readFile(join(directory, "ca.crt"), "utf8"),
            STASH_PG_CHANNEL_BINDING: "disable",
        },
        server: {
            // PostgreSQL 18 on Debian Trixie ships with OpenSSL 3.5.
            image: "postgres:18-trixie@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328",
            entrypoint: [
                "sh",
                "-ec",
                'install -o postgres -g postgres -m 0600 /fixture/server.key /tmp/stash-server.key; exec docker-entrypoint.sh "$@"',
                "stash-smoke",
            ],
            command: [
                "postgres",
                "-c",
                "hba_file=/fixture/pg_hba.conf",
                "-c",
                "ssl=on",
                "-c",
                "ssl_cert_file=/fixture/server.crt",
                "-c",
                "ssl_key_file=/tmp/stash-server.key",
                "-c",
                "ssl_min_protocol_version=TLSv1.3",
                "-c",
                "ssl_groups=MLKEM1024",
                "-c",
                "ssl_tls13_ciphers=TLS_CHACHA20_POLY1305_SHA256",
            ],
        },
    };
};

/** Run the published compose topology with disposable names, volumes and synthetic credentials. */
const smoke = async (image, requirePostQuantumPostgres) => {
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
    const initFile = join(directory, "10-stash.sh");
    const runtimePasswordFile = join(directory, "runtime-db-password");
    const postgresTls = requirePostQuantumPostgres
        ? await postQuantumPostgres(image, directory).catch(async (error) => {
              await rm(directory, { recursive: true, force: true });
              throw error;
          })
        : undefined;
    // Use the real role initializer with fixture-only credentials and private test volumes.
    await writeFile(runtimePasswordFile, secrets[3]);
    await writeFile(
        initFile,
        (
            await readFile(
                new URL("./init-database.sh", import.meta.url),
                "utf8",
            )
        ).replaceAll("\r\n", "\n"),
        { mode: 0o755 },
    );
    await writeFile(
        override,
        JSON.stringify({
            services: {
                stash: {
                    image,
                    pull_policy: "never",
                    container_name: `${project}-app`,
                    volumes: [
                        "smoke-app:/data",
                        "smoke-storage:/data/storage",
                        "smoke-application:/data/application",
                    ],
                    environment: {
                        DATABASE_URL: `postgresql://stash_runtime:${secrets[3]}@postgres:5432/stash`,
                        MIGRATION_DATABASE_URL: `postgresql://stash_admin:${secrets[2]}@postgres:5432/stash`,
                        STASH_LOG_DIR: "/data/logs",
                        ...postgresTls?.client,
                    },
                },
                postgres: {
                    ...postgresTls?.server,
                    container_name: `${project}-db`,
                    volumes: [
                        "smoke-postgres:/var/lib/postgresql",
                        ...(postgresTls
                            ? [
                                  {
                                      type: "bind",
                                      source: directory,
                                      target: "/fixture",
                                      read_only: true,
                                  },
                              ]
                            : []),
                        {
                            type: "bind",
                            source: initFile,
                            target: "/docker-entrypoint-initdb.d/10-stash.sh",
                            read_only: true,
                        },
                    ],
                    environment: {
                        STASH_DB_PASSWORD_FILE:
                            "/run/secrets/runtime-db-password",
                    },
                    secrets: ["runtime-db-password"],
                },
            },
            secrets: { "runtime-db-password": { file: runtimePasswordFile } },
            volumes: {
                "smoke-app": {},
                "smoke-storage": {},
                "smoke-application": {},
                "smoke-postgres": {},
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
        if (postgresTls) {
            assert.equal(await sql("SHOW ssl_groups"), "MLKEM1024");
            assert.equal(
                await sql("SHOW ssl_tls13_ciphers"),
                "TLS_CHACHA20_POLY1305_SHA256",
            );
            console.log(
                "PostgreSQL requires ML-KEM-1024, ChaCha20-Poly1305 and ML-DSA-87 authentication",
            );
        }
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
            "select name || ':' || sha512 from stash.schema_migration order by name",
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
        const password = `Smoke-${randomBytes(16).toString("hex")}!`;
        secrets.push(password);
        const hash = await passwordHash(password);
        await sql(
            `insert into stash."user"(id,email,username,password) values('smoke-admin','smoke@example.invalid','smoke-admin','${hash}'); insert into stash.user_role("user",role) values('smoke-admin','admin'); insert into stash.holding("user",name,symbol,type,units,current_price,currency,price_date) values('smoke-admin','Restore holding','TEST','share',123456.12345678,0.12345678,'AUD','2026-10-30')`,
        );
        await compose(
            "exec",
            "-T",
            "stash",
            "node",
            "-e",
            [
                "const fs = require('node:fs')",
                "const assert = require('node:assert/strict')",
                "const mounts = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\\n').map((line) => line.split(' ')[4])",
                "assert(mounts.includes('/data/storage'))",
                "assert(mounts.includes('/data/application'))",
                "fs.writeFileSync('/data/storage/smoke-binary', Buffer.from([0, 1, 255, 99]))",
                "fs.writeFileSync('/data/application/smoke-settings', 'restored settings')",
            ].join("; "),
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
        const upgraded = await get("/api/auth/session", { headers });
        assert.equal((await upgraded.json()).user.id, "smoke-admin");
        const upgradedCookie = responseCookies(upgraded);
        assert.match(
            upgradedCookie,
            /next-auth\.session-token=stash-session\.v2\./,
        );
        assert.equal(
            (
                await get("/_core/admin/jobs", {
                    headers: { cookie: upgradedCookie, origin },
                })
            ).status,
            200,
            "Core refused the upgraded session",
        );
        /** Use the same protected exchange as the settings page for each export. */
        const downloadRecoveryKey = async () => {
            const recipient = await createRecoveryKeyRecipient();
            const response = await get("/_core/admin/backups/recovery-key", {
                method: "POST",
                headers,
                body: JSON.stringify(recipient.request),
            });
            assert.equal(response.status, 200, "Recovery-key export failed");
            return recipient.open(await response.json());
        };
        const recovery = await downloadRecoveryKey();
        assert.match(recovery.key, /^[a-f0-9]{64}$/);
        secrets.push(recovery.key);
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
        const downloadPath = `/_core/admin/backups/${backups[0].id}/download`;
        const download = await get(downloadPath, { headers });
        assert.equal(download.status, 200);
        const bytes = Buffer.from(await download.arrayBuffer());
        assert.equal(bytes.subarray(0, 8).toString(), "STASHBK2");
        assert.equal(bytes.length, backups[0].size);
        assert.equal(
            createHash("sha512").update(bytes).digest("hex"),
            backups[0].sha512,
        );
        assert.equal(
            (await get("/auth")).status,
            200,
            "Next did not resume after maintenance",
        );
        console.log(
            "Encrypted native backup, authenticated download and supervised web restart passed",
        );

        // Simulate an older checkout's plaintext recovery file using the same fixture key.
        await compose(
            "exec",
            "-T",
            "stash",
            "node",
            "-e",
            "require('node:fs').writeFileSync('/data/backups/recovery.json', process.argv[1], { mode: 0o600 })",
            JSON.stringify(recovery),
        );
        await compose("restart", "stash");
        await compose("up", "--detach", "--wait", "--wait-timeout", "120");
        await compose(
            "exec",
            "-T",
            "stash",
            "node",
            "-e",
            "const envelope = JSON.parse(require('node:fs').readFileSync('/data/backups/recovery.json', 'utf8')); if (typeof envelope !== 'string' || !envelope.startsWith('v2.')) throw new Error('Startup did not seal the fixture key')",
        );
        const upgradedKey = await downloadRecoveryKey();
        assert.ok(
            upgradedKey.id === recovery.id &&
                upgradedKey.key === recovery.key &&
                upgradedKey.version === recovery.version,
            "Startup changed the saved recovery key",
        );
        assert.equal(
            await sql(
                "select name || ':' || sha512 from stash.schema_migration order by name",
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
            "Container restart sealed the saved recovery key and preserved the database and local archive",
        );

        // A broken saved key needs repair, while the exported copy can still restore the archive.
        await compose(
            "exec",
            "-T",
            "stash",
            "node",
            "-e",
            "require('node:fs').writeFileSync('/data/backups/recovery.json', 'null')",
        );
        const degradedResponse = await get("/_core/admin/backups", { headers });
        assert.equal(degradedResponse.status, 200);
        const degraded = await degradedResponse.json();
        assert.equal(degraded.settings.recoveryKeyUnavailable, true);
        assert.equal(degraded.backups[0].id, backups[0].id);
        const blocked = await get("/_core/admin/jobs/commands", {
            method: "POST",
            headers,
            body: JSON.stringify({
                action: "run",
                jobId: "backups",
                requestId: randomUUID(),
            }),
        });
        assert.equal(blocked.status, 409);
        assert.equal((await blocked.json()).code, "recovery_key_unavailable");
        const retainedResponse = await get(downloadPath, { headers });
        assert.equal(retainedResponse.status, 200);
        const retainedArchive = Buffer.from(
            await retainedResponse.arrayBuffer(),
        );
        assert.ok(retainedArchive.equals(bytes), "Retained archive changed");
        console.log(
            "An unreadable saved key blocked new encrypted jobs and preserved the backup download",
        );

        // Replace only this generated fixture stack. The destination deliberately retains AUTH_SECRET
        // to prove restoration invalidates an old signed cookie independently from secret rotation.
        await compose(
            "down",
            "--volumes",
            "--remove-orphans",
            "--timeout",
            "30",
        );
        const destinationKey = randomBytes(32).toString("hex");
        secrets.push(destinationKey);
        environment.STASH_ENCRYPTION_KEY = destinationKey;
        await compose("up", "--detach", "--wait", "--wait-timeout", "120");
        const freshResponse = await get("/_core/setup/status");
        const fresh = await freshResponse.json();
        assert.equal(fresh.configured, false);
        assert.equal(fresh.recoveryAvailable, true);
        const setupCookies = responseCookies(freshResponse);
        const restoreHeaders = {
            cookie: setupCookies,
            origin,
            "x-stash-setup-token": fresh.csrfToken,
        };
        const issuance = await get("/_core/setup/recovery/recipient", {
            method: "POST",
            headers: restoreHeaders,
        });
        assert.equal(issuance.status, 200, "Restore recipient issuance failed");
        const recipient = recoveryStartRecipient.parse(await issuance.json());
        const submission = await sealRecoveryStart(recipient, {
            source: "upload",
            archiveSize: bytes.length,
            encryptionKey: recovery.key,
        });
        const begin = await get("/_core/setup/recovery/begin", {
            method: "POST",
            headers: { ...restoreHeaders, "content-type": "application/json" },
            body: JSON.stringify(submission),
        });
        assert.equal(begin.status, 202);
        const operation = await begin.json();
        assert.equal(operation.phase, "awaiting_upload");
        const uploaded = await get("/_core/setup/recovery/upload", {
            method: "PUT",
            headers: {
                cookie: setupCookies,
                origin,
                "content-type": "application/octet-stream",
            },
            body: retainedArchive,
        });
        assert.equal(uploaded.status, 202);
        let restored;
        for (let attempt = 0; attempt < 180; attempt++) {
            const response = await get("/_core/setup/recovery/status", {
                headers: { cookie: setupCookies, origin },
            });
            assert.equal(response.status, 200);
            restored = (await response.json()).operation;
            assert.equal(restored?.id, operation.id);
            if (["completed", "failed", "cancelled"].includes(restored.phase))
                break;
            await delay(500);
        }
        assert.equal(
            restored?.phase,
            "completed",
            `Restore failed (${restored?.errorCode ?? "deadline"})`,
        );
        assert.equal(
            await sql("select units::text from stash.holding"),
            "123456.12345678",
        );
        assert.equal(
            await sql("select is_setup_complete from stash.instance_config"),
            "t",
        );
        assert.equal(
            await compose(
                "exec",
                "-T",
                "stash",
                "node",
                "-e",
                "process.stdout.write(require('node:fs').readFileSync('/data/storage/smoke-binary').toString('hex'))",
            ),
            "0001ff63",
        );
        assert.equal(
            await compose(
                "exec",
                "-T",
                "stash",
                "node",
                "-e",
                "process.stdout.write(require('node:fs').readFileSync('/data/application/smoke-settings', 'utf8'))",
            ),
            "restored settings",
        );
        for (const cookie of [headers.cookie, upgradedCookie]) {
            assert.equal(
                (
                    await get("/_core/admin/jobs", {
                        headers: { cookie, origin },
                    })
                ).status,
                401,
                "Core accepted a cookie issued before the restore",
            );
            assert.deepEqual(
                await (
                    await get("/api/auth/session", { headers: { cookie } })
                ).json(),
                {},
                "Next authentication accepted a cookie issued before the restore",
            );
        }
        assert.equal(
            (await (await get("/_core/setup/status")).json()).configured,
            true,
        );
        assert.equal((await get("/auth")).status, 200);

        const authCsrfResponse = await get("/api/auth/csrf");
        const authCsrf = await authCsrfResponse.json();
        const plaintextSignIn = await get("/api/auth/callback/credentials", {
            method: "POST",
            headers: {
                cookie: responseCookies(authCsrfResponse),
                origin,
                "content-type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({
                csrfToken: authCsrf.csrfToken,
                username: "smoke-admin",
                password,
                staySignedIn: "false",
                callbackUrl: `${origin}/dashboard`,
                json: "true",
            }),
        });
        assert.equal(
            plaintextSignIn.status,
            401,
            "Next authentication accepted a plaintext password on a protected origin",
        );
        assert.equal(
            (
                await get("/api/auth/credential-recipient", {
                    method: "POST",
                    headers: { origin: "https://other.invalid" },
                })
            ).status,
            403,
            "A different origin was allowed to issue a sign-in recipient",
        );

        const recipientResponse = await get("/api/auth/credential-recipient", {
            method: "POST",
            headers: { origin },
        });
        assert.equal(recipientResponse.status, 200);
        assert.ok(
            recipientResponse.headers
                .get("cache-control")
                ?.split(",")
                .some((directive) => directive.trim() === "no-store"),
        );
        const recipientCookie = recipientResponse.headers
            .getSetCookie()
            .find((cookie) => cookie.startsWith("stash.credential="));
        assert.ok(recipientCookie);
        assert.match(recipientCookie, /;\s*HttpOnly(?:;|$)/i);
        assert.match(recipientCookie, /;\s*SameSite=strict(?:;|$)/i);
        const loginRecipient = credentialRecipient.parse(
            await recipientResponse.json(),
        );
        const sealed = JSON.stringify(
            await sealCredentials("sign-in", loginRecipient, {
                username: "smoke-admin",
                password,
                staySignedIn: false,
            }),
        );
        const csrfCookie = responseCookies(authCsrfResponse);
        const browserCookie = `${csrfCookie}; ${responseCookies(recipientResponse)}`;
        const authenticate = (cookie, csrfToken) =>
            get("/api/auth/callback/credentials", {
                method: "POST",
                headers: {
                    cookie,
                    origin,
                    "content-type": "application/x-www-form-urlencoded",
                },
                body: new URLSearchParams({
                    csrfToken,
                    sealed,
                    callbackUrl: `${origin}/dashboard`,
                    json: "true",
                }),
            });

        const wrongCsrf = await authenticate(browserCookie, "wrong-csrf-token");
        assert.doesNotMatch(
            responseCookies(wrongCsrf),
            /next-auth\.session-token=/,
        );
        assert.equal(
            (await authenticate(csrfCookie, authCsrf.csrfToken)).status,
            401,
            "Next authentication accepted a submission from a browser without the recipient cookie",
        );
        const signedIn = await authenticate(browserCookie, authCsrf.csrfToken);
        assert.ok([200, 302].includes(signedIn.status));
        assert.equal(
            (await authenticate(browserCookie, authCsrf.csrfToken)).status,
            401,
            "Next authentication accepted a replayed sign-in envelope",
        );
        const restoredCookie = responseCookies(signedIn);
        const sessionHeader = signedIn.headers
            .getSetCookie()
            .find((value) => value.startsWith("next-auth.session-token="));
        assert.match(
            restoredCookie,
            /next-auth\.session-token=stash-session\.v2\./,
            "Fresh sign-in did not return a ChaCha20-Poly1305 session",
        );
        assert.ok(sessionHeader);
        assert.doesNotMatch(sessionHeader, /;(?:\s*)(?:Expires|Max-Age)=/i);
        assert.equal(
            (
                await get("/_core/admin/jobs", {
                    headers: { cookie: restoredCookie, origin },
                })
            ).status,
            200,
            "Fresh restored login was refused by core",
        );
        const session = await (
            await get("/api/auth/session", {
                headers: { cookie: restoredCookie },
            })
        ).json();
        assert.equal(session.user.id, "smoke-admin");
        await compose("restart", "stash");
        await compose("up", "--detach", "--wait", "--wait-timeout", "120");
        assert.equal(
            (
                await get("/_core/admin/jobs", {
                    headers: { cookie: restoredCookie, origin },
                })
            ).status,
            200,
        );
        assert.equal((await get("/_core/admin/jobs", { headers })).status, 401);
        console.log(
            "Streamed encrypted restore, data/files, original-password login, old-cookie invalidation and restart passed",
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

await smoke(process.argv[2], process.argv.includes("--postgres-pq-tls"));
