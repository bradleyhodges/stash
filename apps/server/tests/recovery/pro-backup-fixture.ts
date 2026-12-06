import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import pg from "pg";

import type { BackupRecord } from "../../src/services/backups/contracts.js";
import { ProError } from "../../src/services/pro/errors.js";
import type { RemoteBackup } from "../../src/services/pro/remote-contracts.js";
import { createProService } from "../../src/services/pro/service.js";
import {
    type CapturedRecoveryArchive,
    captureRecoveryArchive,
} from "../../src/services/recovery/capture.js";
import { proFixtureKey } from "../pro/state-fixture.js";

const bindingVars = {
    SUPABASE_URL: "https://povjzlybledcbjhiqwup.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_fixture_only_stash_archive_round_trip",
    STASH_PRO_ACCOUNT_ID: "acct_fixture",
    STASH_PRO_PRICE_IDS: "price_pro",
    STASH_PRO_MODE: "test",
};
const bindings = {
    ...bindingVars,
    REQUEST_LIMITER: { limit: async () => ({ success: true }) },
    CREDENTIAL_LIMITER: { limit: async () => ({ success: true }) },
};
const rpcPrefix = "/rest/v1/rpc/";
const storagePrefix = "/storage/v1";
const uploadPrefix = `${storagePrefix}/object/upload/sign/stash_backup/`;
const downloadPrefix = `${storagePrefix}/object/sign/stash_backup/`;
const verificationPrefix = `${storagePrefix}/object/authenticated/stash_backup/`;
const mime = "application/octet-stream";
const allowedArguments = new Set(["p_auth", "p_policy", "p_request"]);
const procedures = new Set([
    "stash_pro_activate",
    "stash_pro_backup_reserve",
    "stash_pro_backup_reserve_v2",
    "stash_pro_backup_status",
    "stash_pro_backup_complete",
    "stash_pro_backup_current",
    "stash_pro_backup_download",
    "stash_pro_monitor",
    "stash_pro_jobs_claim",
    "stash_pro_backup_verify_claim",
    "stash_pro_job_ready",
    "stash_pro_job_finish",
]);

interface DigestSink {
    stream: WritableStream<Uint8Array>;
    digest: Promise<ArrayBuffer>;
}

interface BackupFixtureOptions {
    checkout: string;
    ownerUrl: string;
    root: string;
    archive: string;
    recoveryKey: Uint8Array;
    diagnostic?: (message: string) => void;
}

interface BackupWorkers {
    fetch(request: Request): Promise<Response>;
    maintain(): Promise<void>;
    close(): Promise<void>;
}

/** Load the committed Pro migrations against the selected provider schema and seed a test licence. */
const applyProMigrations = async (
    db: pg.Client,
    workerDir: URL,
): Promise<string> => {
    const migrations = new URL("supabase/migrations/", workerDir);
    for (const name of (await readdir(migrations))
        .filter((item) => item.endsWith(".sql"))
        .sort())
        await db.query(await readFile(new URL(name, migrations), "utf8"));

    const authUser = randomUUID();
    const user = `user_${randomUUID().replaceAll("-", "")}`;
    await db.query("INSERT INTO auth.users (id) VALUES ($1)", [authUser]);
    await db.query(
        `UPDATE public."user" SET id=$1,is_livemode=false,is_lifetime_subscriber=true WHERE auth_user=$2`,
        [user, authUser],
    );
    const key = "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA";
    const { rows: capabilities } = await db.query<{ vault: boolean }>(`
        SELECT to_regclass('vault.decrypted_secrets') IS NOT NULL
            AND to_regprocedure('public.stash_pro_issue_protected_product_key(text,text,text,integer)') IS NOT NULL
            AS vault
    `);
    if (capabilities[0].vault) {
        // Exercise the real Vault storage from issuance through Worker activation and backup restore.
        const issued = await db.query(
            "SELECT key FROM public.stash_pro_issue_protected_product_key($1,$2)",
            [user, key],
        );
        assert.deepEqual(issued.rows, [{ key }]);
        const receipt = await db.query(
            `
            SELECT product.key IS NULL AS no_plaintext, length(product.key_fingerprint) = 128 AS sha512,
                   secret.secret <> $2 AS encrypted
            FROM public.product_key AS product JOIN vault.secrets AS secret ON secret.id = product.key_vault_id
            WHERE product."user" = $1
        `,
            [user, key],
        );
        assert.deepEqual(receipt.rows, [
            { no_plaintext: true, sha512: true, encrypted: true },
        ]);
    } else {
        await db.query(
            "SELECT * FROM public.stash_pro_issue_lifetime_key($1,$2)",
            [user, key],
        );
    }

    return user;
};

export const fixtureBackupLimit = 50 * 1024 * 1024;

/** Check the stored bytes independently of the client without loading the archive into memory. */
const checkArchiveBytes = async (
    stream: AsyncIterable<Buffer>,
): Promise<{ size: number; sha512: string }> => {
    const digest = createHash("sha512");
    const magic = Buffer.alloc(8);
    let size = 0;
    for await (const chunk of stream) {
        if (size < magic.length)
            chunk.copy(magic, size, 0, magic.length - size);
        size += chunk.length;
        digest.update(chunk);
    }
    assert.equal(magic.toString("ascii"), "STASHBK2");

    return { size, sha512: digest.digest("hex") };
};

/** Exercise the same Stash client flow against either real Storage or the in-process fixture. */
const exerciseBackup = async (
    options: BackupFixtureOptions,
    fetcher: typeof fetch,
    verifyPending: () => Promise<void>,
    corruptNextUpload: () => void,
    retireFailedUpload?: (backup: RemoteBackup) => Promise<void>,
): Promise<{ source: CapturedRecoveryArchive; expected: RemoteBackup }> => {
    const service = createProService({
        dataDirectory: join(options.root, "pro-client"),
        encryptionKey: proFixtureKey,
        fetch: fetcher,
        metadata: async () => ({
            isDocker: true,
            os: "linux",
            osVersion: "6.1",
            sourceVersion: "1.0.0",
            sourceCommit: "abcdef123",
            postgresVersion: "18",
        }),
        backupPollWait: verifyPending,
    });
    let capture: CapturedRecoveryArchive | undefined;
    try {
        const archive = await checkArchiveBytes(
            createReadStream(options.archive),
        );
        const now = Date.now();
        const record: BackupRecord = {
            version: 1,
            id: `${now}-${randomUUID()}`,
            createdAt: new Date(now).toISOString(),
            sequence: 1,
            ...archive,
            recoveryKeyId: createHash("sha512")
                .update(options.recoveryKey)
                .digest("hex")
                .slice(0, 64),
            encryption: "ml-kem-1024-chacha20-poly1305",
            appVersion: "1.0.0",
            sourceCommit: "abcdef123",
            postgresVersion: "18",
        };
        await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
        await assert.rejects(
            service.uploadBackup(
                {
                    ...record,
                    id: `${now}-${randomUUID()}`,
                    size: fixtureBackupLimit + 1,
                },
                options.archive,
            ),
            { code: "payload_too_large" },
        );
        const uploadStarted = performance.now();
        await service.uploadBackup(record, options.archive);
        options.diagnostic?.(
            `Uploaded and verified in ${Math.round(performance.now() - uploadStarted)} ms`,
        );
        const first = await service.getRemoteBackup();
        assert.ok(first);
        assert.equal(first.sha512, record.sha512);
        assert.equal(first.encryption, record.encryption);

        // Change the tag after the client's integrity check and keep the archive size intact.
        corruptNextUpload();
        await assert.rejects(
            service.uploadBackup(
                { ...record, id: `${now}-${randomUUID()}`, sequence: 2 },
                options.archive,
            ),
            (error: unknown) =>
                error instanceof ProError &&
                error.code === "verification_failed",
        );
        if (retireFailedUpload) await retireFailedUpload(first);

        const downloadStarted = performance.now();
        const expected = await service.downloadRemote(
            async (stream, receipt, signal) => {
                capture = await captureRecoveryArchive({
                    stream,
                    path: join(options.root, "downloaded.stashbackup"),
                    size: receipt.size,
                    signal,
                });
            },
        );
        options.diagnostic?.(
            `Downloaded and verified the checksum in ${Math.round(performance.now() - downloadStarted)} ms`,
        );
        assert.deepEqual(expected, first);
        assert.ok(capture && capture.encryption !== "none");
        assert.deepEqual(
            await checkArchiveBytes(
                capture.file.createReadStream({ autoClose: false, start: 0 }),
            ),
            archive,
        );

        return { source: capture, expected };
    } catch (error) {
        await capture?.close();
        throw error;
    } finally {
        await service.close();
    }
};

/** Make the failed fixture upload's cleanup due, then check the real Storage result. */
const checkFailedUploadCleanup = async (
    connectionString: string,
    failedObject: string,
    current: RemoteBackup,
    workers: BackupWorkers,
): Promise<void> => {
    const db = new pg.Client({ connectionString });
    await db.connect();
    try {
        // Skip the normal grace period only for the failed upload in this disposable database.
        const due = await db.query(
            `
            UPDATE public.stash_pro_job AS job SET available_at = clock_timestamp()
            FROM public.stash_pro_backup_upload AS upload
            WHERE upload.object_path = $1 AND upload.state = 'failed'
                AND upload.failure = 'verification_failed'
                AND job.kind = 'delete' AND job.completed_at IS NULL
                AND job.upload = upload.id
                AND EXISTS (
                    SELECT 1 FROM public.stash_pro_job AS verification
                    WHERE verification.upload = upload.id AND verification.kind = 'verify'
                        AND verification.completed_at IS NOT NULL AND verification.attempts > 0
                )
                AND EXISTS (
                    SELECT 1 FROM storage.objects AS object
                    WHERE object.id = upload.object_id AND object.bucket_id = 'stash_backup'
                        AND object.name = upload.object_path AND NOT object.is_delete_marker
                )
            RETURNING job.id
        `,
            [failedObject],
        );
        assert.equal(
            due.rowCount,
            1,
            "The failed replacement must have a deletion job",
        );
        await workers.maintain();

        // The next authenticated download must still resolve to the original live object.
        const { rows } = await db.query(`
            SELECT name FROM storage.objects
            WHERE bucket_id = 'stash_backup' AND NOT is_delete_marker
        `);
        assert.deepEqual(rows, [{ name: `pro-v1/${current.backupId}.stash` }]);
    } finally {
        await db.end();
    }
};

/** Model a provider's expiring grant while keeping its signing boundary local. */
const ticket = (seconds: number): string => {
    const exp = Math.floor(Date.now() / 1000) + seconds;

    return `test.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.signature`;
};

/** Provide the Node streaming digest sink for the Worker maintenance adapter. */
const digestSink = (algorithm: "SHA-256" | "SHA-512"): DigestSink => {
    assert.equal(algorithm, "SHA-512");
    const hash = createHash(algorithm);
    let complete: (bytes: ArrayBuffer) => void = () => {};
    let fail: (reason: unknown) => void = () => {};
    const digest = new Promise<ArrayBuffer>((resolve, reject) => {
        complete = resolve;
        fail = reject;
    });
    const stream = new WritableStream<Uint8Array>({
        write: (chunk) => {
            hash.update(chunk);
        },
        close: () => complete(Uint8Array.from(hash.digest()).buffer),
        abort: fail,
    });

    return { stream, digest };
};

/** Upload and verify real Stash bytes on the Pro branch, then download the verified archive. */
export const roundTripProBackup = async (
    options: BackupFixtureOptions,
): Promise<{ source: CapturedRecoveryArchive; expected: RemoteBackup }> => {
    // The PostgREST and Storage substitutes route only fixture traffic. Require a local cluster.
    const databaseUrl = new URL(options.ownerUrl);
    assert.ok(["127.0.0.1", "[::1]"].includes(databaseUrl.hostname));
    assert.ok(
        isAbsolute(options.checkout),
        "STASH_PRO_CHECKOUT must be absolute",
    );
    const workerDir = pathToFileURL(
        `${resolve(options.checkout, "workers/pro-services")}${sep}`,
    );
    const {
        createWorker,
    }: {
        createWorker: (
            service: "activation" | "entitlements",
            dependencies: { fetch: typeof fetch },
        ) => {
            fetch: (
                request: Request,
                env: typeof bindings,
            ) => Promise<Response>;
        };
    } = await import(new URL("src/worker.ts", workerDir).href);
    const {
        maintain,
    }: {
        maintain: (
            env: typeof bindings,
            dependencies: { fetch: typeof fetch; digest: typeof digestSink },
        ) => Promise<void>;
    } = await import(new URL("src/maintenance.ts", workerDir).href);

    /** Run the Worker handlers in-process for the lightweight database fixture. */
    const inProcessWorkers = (
        env: typeof bindings,
        upstream: typeof fetch,
    ): BackupWorkers => {
        const activation = createWorker("activation", { fetch: upstream });
        const entitlements = createWorker("entitlements", { fetch: upstream });

        return {
            fetch: (request: Request) => {
                const origin = new URL(request.url).origin;
                if (origin === "https://activation.usestash.net")
                    return activation.fetch(request, env);
                assert.equal(origin, "https://entitlements.usestash.net");

                return entitlements.fetch(request, env);
            },
            maintain: () =>
                maintain(env, { fetch: upstream, digest: digestSink }),
            close: async () => {},
        };
    };

    /** Run the same client flow with either the in-process or native Worker handlers. */
    const run = async (
        vars: typeof bindingVars,
        upstream: typeof fetch,
        supabaseDatabase?: string,
    ) => {
        let workers: BackupWorkers;
        if (supabaseDatabase) {
            const {
                createBackupRuntime,
            }: {
                createBackupRuntime: (
                    vars: typeof bindingVars,
                    upstream: typeof fetch,
                ) => Promise<BackupWorkers>;
            } = await import(
                new URL("tests/backup-runtime.ts", workerDir).href
            );
            workers = await createBackupRuntime(vars, upstream);
        } else workers = inProcessWorkers({ ...bindings, ...vars }, upstream);
        let corruptNext = false;
        let failedObject: string | undefined;
        const fetcher: typeof fetch = async (input, init) => {
            const url = new URL(String(input));
            if (url.origin === vars.SUPABASE_URL) {
                const headers = new Headers(init?.headers);
                assert.equal(headers.get("authorization"), null);
                assert.equal(headers.get("apikey"), null);
                assert.ok(
                    url.pathname.startsWith(uploadPrefix) ||
                        url.pathname.startsWith(downloadPrefix),
                );
                if (
                    corruptNext &&
                    init?.method === "PUT" &&
                    url.pathname.startsWith(uploadPrefix)
                ) {
                    corruptNext = false;
                    failedObject = url.pathname.slice(uploadPrefix.length);
                    const bytes = await new Response(init.body).bytes();
                    bytes[bytes.length - 1] ^= 1;
                    const corrupted = { ...init, body: bytes };
                    if (supabaseDatabase) {
                        // Simulate a raced upload whose response was lost before the signed PUT retries.
                        const stored = await upstream(input, corrupted);
                        await stored.body?.cancel();
                        assert.equal(stored.status, 200);
                    }

                    return upstream(input, corrupted);
                }

                return upstream(input, init);
            }

            return workers.fetch(new Request(input, init));
        };

        try {
            return await exerciseBackup(
                options,
                fetcher,
                workers.maintain,
                () => {
                    corruptNext = true;
                },
                supabaseDatabase
                    ? (current) => {
                          assert.ok(failedObject);

                          return checkFailedUploadCleanup(
                              supabaseDatabase,
                              failedObject,
                              current,
                              workers,
                          );
                      }
                    : undefined,
            );
        } finally {
            await workers.close();
        }
    };

    const storageOrigin = process.env.STASH_PRO_SUPABASE_URL;
    if (storageOrigin) {
        const local = new URL(storageOrigin);
        assert.ok(
            local.protocol === "http:" &&
                ["127.0.0.1", "[::1]"].includes(local.hostname),
        );
        assert.equal(local.href, `${local.origin}/`);
        const serviceRole = process.env.STASH_PRO_SUPABASE_SERVICE_ROLE_KEY;
        assert.ok(
            serviceRole,
            "Provide the disposable Supabase service-role key",
        );
        const env = {
            ...bindingVars,
            SUPABASE_SECRET_KEY: serviceRole,
        };
        const connectionString = process.env.STASH_PRO_SUPABASE_DB_URL;
        assert.ok(
            connectionString,
            "Provide the disposable Supabase database URL",
        );
        const providerDatabase = new URL(connectionString);
        assert.ok(
            ["postgres:", "postgresql:"].includes(providerDatabase.protocol),
        );
        assert.ok(["127.0.0.1", "[::1]"].includes(providerDatabase.hostname));
        assert.ok(!providerDatabase.search && !providerDatabase.hash);

        const db = new pg.Client({ connectionString });
        await db.connect();
        let user: string;
        try {
            const { rows } = await db.query(`
                SELECT NOT EXISTS (SELECT 1 FROM auth.users)
                    AND NOT EXISTS (SELECT 1 FROM storage.buckets)
                    AND to_regnamespace('stripe') IS NULL
                    AND to_regnamespace('pro') IS NULL
                    AND NOT EXISTS (
                        SELECT 1 FROM pg_class
                        WHERE relnamespace='public'::regnamespace
                            AND relkind IN ('r','p','v','m','f','S')
                    ) AS fresh
            `);
            assert.equal(
                rows[0].fresh,
                true,
                "Use a fresh, disposable Supabase stack",
            );

            // Reuse the app fixtures while keeping Supabase's built-in Auth and Storage schemas.
            const fixture = await readFile(
                new URL("tests/fixture.sql", workerDir),
                "utf8",
            );
            const start = fixture.indexOf("CREATE SCHEMA stripe;");
            assert.ok(start > 0);
            await db.query(fixture.slice(start));
            user = await applyProMigrations(db, workerDir);
            await db.query("NOTIFY pgrst, 'reload schema'");
        } finally {
            await db.end();
        }
        const headers = {
            Authorization: `Bearer ${serviceRole}`,
            apikey: serviceRole,
            "Content-Type": "application/json",
        };
        // Confirm the local HTTP API serves the newly seeded database before creating a bucket.
        const check = new URL(`${local.origin}/rest/v1/user`);
        check.searchParams.set("select", "id");
        check.searchParams.set("id", `eq.${user}`);
        let paired = false;
        for (let attempt = 0; attempt < 15; attempt++) {
            const response = await fetch(check, {
                headers,
                redirect: "error",
                signal: AbortSignal.timeout(2000),
            });
            if (response.ok) {
                assert.deepEqual(await response.json(), [{ id: user }]);
                paired = true;
                break;
            }
            await response.body?.cancel();
            assert.equal(
                response.status,
                404,
                "Read back the seeded user through PostgREST",
            );
            await delay(100);
        }
        assert.ok(
            paired,
            "The local Supabase API must serve the seeded fixture database",
        );

        const bucket = await fetch(`${local.origin}${storagePrefix}/bucket`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                id: "stash_backup",
                name: "stash_backup",
                public: false,
                file_size_limit: fixtureBackupLimit,
                allowed_mime_types: [mime],
            }),
            redirect: "error",
            signal: AbortSignal.timeout(2000),
        });
        await bucket.body?.cancel();
        assert.equal(bucket.status, 200, "Create the test-only Storage bucket");

        return run(
            env,
            (input, init) => {
                const target = new URL(String(input));
                assert.equal(target.origin, env.SUPABASE_URL);

                // Keep the production origin checks while sending only to the disposable local service.
                return fetch(
                    `${local.origin}${target.pathname}${target.search}`,
                    {
                        ...init,
                        redirect: "error",
                    },
                );
            },
            connectionString,
        );
    }

    const databaseName = `stash_pro_recovery_${randomUUID().replaceAll("-", "")}`;
    const admin = new pg.Client({ connectionString: databaseUrl.href });
    await admin.connect();
    let rolesCreated = false;
    try {
        const existing = await admin.query(
            "SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')",
        );
        assert.equal(
            existing.rowCount,
            0,
            "Run the joint fixture against a fresh PostgreSQL cluster",
        );
        await admin.query(`CREATE DATABASE "${databaseName}"`);
        databaseUrl.pathname = `/${databaseName}`;
        const db = new pg.Client({ connectionString: databaseUrl.href });
        await db.connect();
        const rpcPool = new pg.Pool({ connectionString: databaseUrl.href });
        try {
            await db.query(
                await readFile(new URL("tests/fixture.sql", workerDir), "utf8"),
            );
            rolesCreated = true;
            await applyProMigrations(db, workerDir);

            const objects = new Map<string, Uint8Array>();
            const grants = new Map<string, string>();
            const etag = '"fixture-etag"';

            // Translate the Worker’s PostgREST requests into real parameterized PostgreSQL calls.
            const upstream: typeof fetch = async (input, init) => {
                const { pathname, origin, searchParams } = new URL(
                    String(input),
                );
                assert.equal(origin, bindings.SUPABASE_URL);
                const method = init?.method ?? "GET";
                const headers = new Headers(init?.headers);
                if (pathname.startsWith(rpcPrefix)) {
                    const procedure = pathname.slice(rpcPrefix.length);
                    assert.ok(
                        procedures.has(procedure),
                        `Unexpected RPC ${procedure}`,
                    );
                    assert.equal(
                        headers.get("apikey"),
                        bindings.SUPABASE_SECRET_KEY,
                    );
                    const fields = Object.entries(
                        JSON.parse(String(init?.body)),
                    );
                    assert.ok(
                        fields.every(([name]) => allowedArguments.has(name)),
                    );
                    const args = fields.map(
                        ([name], index) => `${name} => $${index + 1}::jsonb`,
                    );
                    const connection = await rpcPool.connect();
                    try {
                        await connection.query(
                            "BEGIN; SET LOCAL ROLE service_role",
                        );
                        const { rows } = await connection.query(
                            `SELECT public.${procedure}(${args.join(", ")}) AS result`,
                            fields.map(([, value]) => JSON.stringify(value)),
                        );
                        await connection.query("COMMIT");

                        return Response.json(rows[0].result);
                    } catch (error) {
                        await connection.query("ROLLBACK");
                        throw error;
                    } finally {
                        connection.release();
                    }
                }

                // Storage signs the exact path and keeps provider credentials away from instance uploads and downloads.
                if (
                    method === "GET" &&
                    pathname === `${storagePrefix}/bucket/stash_backup`
                )
                    return Response.json({
                        id: "stash_backup",
                        public: false,
                        file_size_limit: fixtureBackupLimit,
                        allowed_mime_types: [mime],
                    });
                for (const prefix of [uploadPrefix, downloadPrefix]) {
                    if (!pathname.startsWith(prefix)) continue;
                    const object = pathname.slice(prefix.length);
                    if (method === "POST") {
                        assert.equal(
                            headers.get("apikey"),
                            bindings.SUPABASE_SECRET_KEY,
                        );
                        const upload = prefix === uploadPrefix;
                        if (upload)
                            assert.equal(headers.get("x-upsert"), "false");
                        const token = ticket(upload ? 7200 : 60);
                        grants.set(pathname, token);
                        const url = `${origin}${pathname}?token=${token}`;

                        return Response.json(
                            upload ? { url } : { signedURL: url },
                        );
                    }

                    assert.equal(
                        searchParams.get("token"),
                        grants.get(pathname),
                    );
                    assert.equal(headers.get("authorization"), null);
                    assert.equal(headers.get("apikey"), null);
                    if (method === "PUT" && prefix === uploadPrefix) {
                        assert.ok(!objects.has(object));
                        const request = new Request(input, init);
                        const bytes = new Uint8Array(
                            await request.arrayBuffer(),
                        );
                        assert.equal(headers.get("content-type"), mime);
                        assert.equal(
                            headers.get("content-length"),
                            String(bytes.length),
                        );
                        objects.set(object, bytes);
                        await db.query(
                            "INSERT INTO storage.objects (id,bucket_id,name,version,metadata) VALUES ($1,'stash_backup',$2,$3,$4)",
                            [
                                randomUUID(),
                                object,
                                randomUUID(),
                                {
                                    size: bytes.length,
                                    mimetype: mime,
                                    eTag: etag,
                                },
                            ],
                        );

                        return Response.json({ Key: `stash_backup/${object}` });
                    }
                    assert.equal(method, "GET");
                    assert.equal(prefix, downloadPrefix);
                    const bytes = objects.get(object);
                    assert.ok(bytes);

                    return new Response(Uint8Array.from(bytes), {
                        headers: {
                            "Content-Type": mime,
                            "Content-Length": String(bytes.length),
                            ETag: etag,
                        },
                    });
                }

                assert.equal(method, "GET");
                assert.ok(
                    pathname.startsWith(verificationPrefix),
                    `Unexpected Storage path ${pathname}`,
                );
                assert.equal(headers.get("if-match"), etag);
                const bytes = objects.get(
                    pathname.slice(verificationPrefix.length),
                );
                assert.ok(bytes);
                const body = new ReadableStream<Uint8Array>({
                    start(controller) {
                        controller.enqueue(bytes.subarray(0, 3));
                        controller.enqueue(bytes.subarray(3));
                        controller.close();
                    },
                });

                return new Response(body, {
                    headers: {
                        "Content-Type": mime,
                        "Content-Length": String(bytes.length),
                        ETag: etag,
                    },
                });
            };
            return await run(bindingVars, upstream);
        } finally {
            await rpcPool.end();
            await db.end();
        }
    } finally {
        try {
            await admin.query(
                `DROP DATABASE IF EXISTS "${databaseName}" WITH(FORCE)`,
            );
            if (rolesCreated)
                await admin.query(
                    "DROP ROLE IF EXISTS anon, authenticated, service_role",
                );
        } finally {
            await admin.end();
        }
    }
};
