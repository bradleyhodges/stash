import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

import pg from "pg";

import type { BackupRecord } from "../../src/services/backups/contracts.js";
import { ProError } from "../../src/services/pro/errors.js";
import type { RemoteBackup } from "../../src/services/pro/remote-contracts.js";
import { createProService } from "../../src/services/pro/service.js";

const bindings = {
    SUPABASE_URL: "https://povjzlybledcbjhiqwup.supabase.co",
    SUPABASE_SECRET_KEY: "sb_secret_fixture_only_stash_archive_round_trip",
    STASH_PRO_ACCOUNT_ID: "acct_fixture",
    STASH_PRO_PRICE_IDS: "price_pro",
    STASH_PRO_MODE: "test",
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
    "stash_pro_backup_status",
    "stash_pro_backup_complete",
    "stash_pro_backup_current",
    "stash_pro_backup_download",
    "stash_pro_monitor",
    "stash_pro_jobs_claim",
    "stash_pro_job_ready",
    "stash_pro_job_finish",
]);

interface DigestSink {
    stream: WritableStream<Uint8Array>;
    digest: Promise<ArrayBuffer>;
}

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
export const roundTripProBackup = async (options: {
    checkout: string;
    ownerUrl: string;
    root: string;
    archive: string;
    recoveryKey: Uint8Array;
}): Promise<{ source: string; expected: RemoteBackup }> => {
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
            // Run the sibling repository's actual migrations on the Pro fixture schema.
            await db.query(
                await readFile(new URL("tests/fixture.sql", workerDir), "utf8"),
            );
            rolesCreated = true;
            const migrations = new URL("supabase/migrations/", workerDir);
            for (const name of (await readdir(migrations))
                .filter((item) => item.endsWith(".sql"))
                .sort()) {
                await db.query(
                    await readFile(new URL(name, migrations), "utf8"),
                );
            }
            await db.query(`
                INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-000000000001');
                UPDATE public."user" SET id='fixture_user',is_livemode=false,is_lifetime_subscriber=true
                    WHERE auth_user='00000000-0000-0000-0000-000000000001';
                SELECT * FROM public.stash_pro_issue_lifetime_key('fixture_user','AAAAA-AAAAA-AAAAA-AAAAA-AAAAA');
            `);

            const objects = new Map<string, Uint8Array>();
            const grants = new Map<string, string>();
            let corruptNext = false;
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
                        file_size_limit: 536870912,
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
                        if (corruptNext) bytes[bytes.length - 1] ^= 1;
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
            const activation = createWorker("activation", { fetch: upstream });
            const entitlements = createWorker("entitlements", {
                fetch: upstream,
            });
            const fetcher: typeof fetch = (input, init) => {
                const origin = new URL(String(input)).origin;
                if (origin === bindings.SUPABASE_URL)
                    return upstream(input, init);
                const request = new Request(input, init);
                if (origin === "https://activation.usestash.net")
                    return activation.fetch(request, bindings);
                assert.equal(origin, "https://entitlements.usestash.net");

                return entitlements.fetch(request, bindings);
            };
            const service = createProService({
                dataDirectory: join(options.root, "pro-client"),
                fetch: fetcher,
                metadata: async () => ({
                    isDocker: true,
                    os: "linux",
                    osVersion: "6.1",
                    sourceVersion: "1.0.0",
                    sourceCommit: "abcdef123",
                    postgresVersion: "18",
                }),
                backupPollWait: async () =>
                    maintain(bindings, { fetch: upstream, digest: digestSink }),
            });
            try {
                const archive = await readFile(options.archive);
                assert.equal(
                    archive.subarray(0, 8).toString("ascii"),
                    "STASHBK2",
                );
                const now = Date.now();
                const record: BackupRecord = {
                    version: 1,
                    id: `${now}-${randomUUID()}`,
                    createdAt: new Date(now).toISOString(),
                    sequence: 1,
                    size: archive.length,
                    sha512: createHash("sha512").update(archive).digest("hex"),
                    recoveryKeyId: createHash("sha256")
                        .update(options.recoveryKey)
                        .digest("hex"),
                    encryption: "ml-kem-1024-chacha20-poly1305",
                    appVersion: "1.0.0",
                    sourceCommit: "abcdef123",
                    postgresVersion: "18",
                };
                await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
                await service.uploadBackup(record, options.archive);
                const first = await service.getRemoteBackup();
                assert.ok(first);
                assert.equal(first.sha512, record.sha512);
                assert.equal(first.encryption, record.encryption);

                // A corrupted Storage copy with the same size and ETag must never replace the last good backup.
                corruptNext = true;
                await assert.rejects(
                    service.uploadBackup(
                        {
                            ...record,
                            id: `${now}-${randomUUID()}`,
                            sequence: 2,
                        },
                        options.archive,
                    ),
                    (error: unknown) =>
                        error instanceof ProError &&
                        error.code === "verification_failed",
                );

                const source = join(options.root, "downloaded.stashbackup");
                const expected = await service.downloadRemote(source);
                assert.deepEqual(expected, first);
                assert.deepEqual(await readFile(source), archive);

                return { source, expected };
            } finally {
                await service.close();
            }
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
                    "DROP ROLE anon, authenticated, service_role",
                );
        } finally {
            await admin.end();
        }
    }
};
