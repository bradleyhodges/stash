import assert from "node:assert/strict";
import {
    createCipheriv,
    createHash,
    randomBytes,
    randomUUID,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { test } from "node:test";

import { createEncryption } from "@repo/crypto/encryption";
import {
    migrateDatabase,
    migrationManifest,
} from "@repo/database/scripts/migrations.mjs";
import pg from "pg";

import { createArchive } from "../../src/services/backups/archive.js";
import { dumpDatabase } from "../../src/services/backups/database.js";
import { stageDatabaseDump } from "../../src/services/backups/staged-dump.js";
import { hasRecoveryCommit } from "../../src/services/recovery/commit.js";
import { restoreArchive } from "../../src/services/recovery/restore.js";
import {
    fixtureBackupLimit,
    roundTripProBackup,
} from "./pro-backup-fixture.js";

const mebibyte = 1024 * 1024;

/** Add an incompressible attachment with enough headroom for the database and archive headers. */
const writeNearLimitAttachment = async (path: string): Promise<string> => {
    const digest = createHash("sha512");
    const payloadBytes = fixtureBackupLimit - mebibyte;
    function* chunks(): Generator<Buffer> {
        for (let written = 0; written < payloadBytes; written += mebibyte) {
            const bytes = randomBytes(mebibyte);
            digest.update(bytes);
            yield bytes;
        }
    }
    await pipeline(chunks(), createWriteStream(path, { flags: "wx" }));

    return digest.digest("hex");
};

/** Model a credential from a real pre-upgrade database with its original instance key. */
const legacyCredential = (key: string, plaintext: string): string => {
    const nonce = randomBytes(12);
    const cipher = createCipheriv(
        "aes-256-gcm",
        Buffer.from(key, "hex"),
        nonce,
    );
    cipher.setAAD(Buffer.from("@repo/crypto:v1:aes-256-gcm"));
    const ciphertext = Buffer.concat([
        cipher.update(plaintext, "utf8"),
        cipher.final(),
    ]);

    return `v1.${nonce.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
};

test("a real encrypted older backup restores through isolated schemas with new credentials and atomic files", async (t) => {
    const proCheckout = process.env.STASH_PRO_CHECKOUT;
    const supabase = process.env.STASH_PRO_SUPABASE_URL;
    const nearLimit = process.env.STASH_PRO_TEST_NEAR_LIMIT === "1";
    assert.ok(
        !supabase || proCheckout,
        "Set STASH_PRO_CHECKOUT to exercise local Supabase",
    );
    assert.ok(
        !nearLimit || supabase,
        "The near-limit test requires the disposable Supabase stack",
    );
    const ownerUrl = proCheckout
        ? process.env.MIGRATION_DATABASE_URL
        : (process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL);
    assert.ok(ownerUrl);
    if (proCheckout) {
        // Reject provider URLs before opening the owner connection or creating fixture databases.
        const target = new URL(ownerUrl);
        assert.ok(
            isAbsolute(proCheckout),
            "STASH_PRO_CHECKOUT must be absolute",
        );
        assert.ok(["postgres:", "postgresql:"].includes(target.protocol));
        assert.ok(
            ["127.0.0.1", "[::1]"].includes(target.hostname),
            "Use a numeric loopback address for the joint fixture",
        );
        assert.ok(
            !target.search && !target.hash,
            "Supply a plain loopback migration owner URL",
        );
    }
    const admin = new pg.Client({ connectionString: ownerUrl });
    const root = await mkdtemp(join(tmpdir(), "stash-restore-pipeline-"));
    const names = [0, 1].map(
        () => `stash_restore_pipeline_${randomBytes(10).toString("hex")}`,
    );
    const clients: pg.Client[] = [];
    let capture:
        | Awaited<ReturnType<typeof roundTripProBackup>>["source"]
        | undefined;
    await admin.connect();
    try {
        if (proCheckout) {
            const existing = await admin.query(
                "SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')",
            );
            assert.equal(
                existing.rowCount,
                0,
                "Run the joint fixture against a fresh PostgreSQL cluster",
            );
        }
        const urls: string[] = [];
        for (const [index, name] of names.entries()) {
            await admin.query(`CREATE DATABASE "${name}"`);
            const url = new URL(ownerUrl);
            url.pathname = `/${name}`;
            urls.push(url.href);
            const client = new pg.Client({ connectionString: url.href });
            clients.push(client);
            await client.connect();
            await migrateDatabase(
                client,
                index === 0
                    ? { through: "0010-pro-product-key-secret.sql" }
                    : {},
            );
        }
        const [source, destination] = clients;
        const sourceKey = randomBytes(32).toString("hex");
        const destinationKey = randomBytes(32).toString("hex");
        const secret = JSON.stringify({
            purpose: "instance-config:redbark_api_key",
            value: "source-private-provider-key",
        });
        await source.query(
            `INSERT INTO stash."user"(id,email,username) VALUES('restored-admin','restore@example.invalid','restored-admin')`,
        );
        await source.query(
            `INSERT INTO stash.user_role("user",role) VALUES('restored-admin','admin')`,
        );
        await source.query(
            "UPDATE stash.instance_config SET redbark_api_key=$1,is_setup_complete=true",
            [legacyCredential(sourceKey, secret)],
        );
        const browserEndpoint = "https://web.push.apple.com/restore-fixture";
        const browserHash = createHash("sha256")
            .update(browserEndpoint)
            .digest("hex");
        const browserSecret = JSON.stringify({
            purpose: "stash:notifications:push:restored-admin",
            value: JSON.stringify({
                endpoint: browserEndpoint,
                keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
            }),
        });
        const browserId = (
            await source.query<{ id: string }>(
                `INSERT INTO stash.push_subscription ("user",endpoint_hash,subscription,label)
             VALUES ('restored-admin',$1,$2,'Restored browser') RETURNING id`,
                [browserHash, legacyCredential(sourceKey, browserSecret)],
            )
        ).rows[0]?.id;
        assert.ok(browserId);
        await source.query(
            `INSERT INTO stash.holding("user",name,symbol,type,units,current_price,currency,price_date) VALUES('restored-admin','Exact holding','TEST','share',123456.12345678,0.12345678,'AUD','2026-10-30')`,
        );
        const logo = Buffer.from(
            "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA",
            "base64",
        );
        await source.query(
            `WITH merchant AS (
                INSERT INTO stash.merchant(lookup_key, descriptor) VALUES ('restore-logo', 'Restored Logo') RETURNING id
            )
            INSERT INTO stash.merchant_logo(merchant_id, content, content_type, sha256, domain, expires_at)
            SELECT id,$1,'image/webp',$2,'example.invalid','infinity' FROM merchant`,
            [logo, createHash("sha256").update(logo).digest("hex")],
        );
        const storage = join(root, "source-storage");
        const application = join(root, "source-application");
        await mkdir(storage);
        await mkdir(join(application, "pro"), { recursive: true });
        await writeFile(
            join(storage, "photo.webp"),
            Buffer.from([0, 1, 255, 99]),
        );
        const attachment = "near-limit-attachment.bin";
        const expectedAttachment = nearLimit
            ? await writeNearLimitAttachment(join(storage, attachment))
            : null;
        await writeFile(
            join(application, "settings.json"),
            "restored-app-data",
        );
        await writeFile(
            join(application, "pro", "state.json"),
            "old-pro-identity",
        );
        const captureStarted = performance.now();
        const dump = join(root, "database.dump");
        const dumpSignal = AbortSignal.timeout(30_000);
        const databaseDump = await stageDatabaseDump(
            dump,
            true,
            async (output) => {
                await dumpDatabase({
                    output,
                    workingDirectory: root,
                    signal: dumpSignal,
                    env: {
                        DATABASE_URL: urls[0],
                        MIGRATION_DATABASE_URL: urls[0],
                    },
                });
            },
            dumpSignal,
        );
        const encrypted = join(root, "archive.stashbackup");
        const archiveKey = randomBytes(32);
        const archive = await createArchive({
            destination: encrypted,
            databaseDump,
            recoveryKey: archiveKey,
            instanceMetadata: Buffer.from(
                JSON.stringify({ version: 1, encryptionKey: sourceKey }),
            ),
            manifest: {
                format: 1,
                createdAt: new Date().toISOString(),
                appVersion: "1.0.0",
                sourceCommit: "abcdef123",
                postgresVersion: "18",
            },
            directories: [
                { path: storage, prefix: "storage" },
                { path: application, prefix: "application" },
            ],
        });
        if (nearLimit) {
            assert.ok(archive.size >= fixtureBackupLimit - mebibyte);
            assert.ok(archive.size <= fixtureBackupLimit);
            t.diagnostic(
                `Captured ${(archive.size / mebibyte).toFixed(2)} MiB in ${Math.round(performance.now() - captureStarted)} ms`,
            );
        }
        const restoreInput = proCheckout
            ? await roundTripProBackup({
                  checkout: proCheckout,
                  ownerUrl,
                  root,
                  archive: encrypted,
                  recoveryKey: archiveKey,
                  diagnostic: nearLimit
                      ? (message) => t.diagnostic(message)
                      : undefined,
              })
            : { source: encrypted };
        if (typeof restoreInput.source !== "string")
            capture = restoreInput.source;
        if (proCheckout)
            t.diagnostic(
                supabase
                    ? "Pro in workerd verified the Supabase upload, cleaned up the corrupt replacement, and served the original bytes for restore"
                    : "Pro with the Storage fixture verified the uploaded archive, preserved it after a corrupt replacement, and served the same bytes for restore",
            );
        const data = join(root, "data");
        await mkdir(join(data, "storage"), { recursive: true });
        await mkdir(join(data, "application", "pro"), { recursive: true });
        await writeFile(join(data, "storage", "old.txt"), "fresh destination");
        await writeFile(
            join(data, "application", "pro", "state.json"),
            "current-pro-identity",
        );
        const env = {
            DATABASE_URL: urls[1],
            MIGRATION_DATABASE_URL: urls[1],
            STASH_DATA_DIR: data,
            STASH_ENCRYPTION_KEY: destinationKey,
        };
        const phases: string[] = [];
        const options = {
            id: randomUUID(),
            ...restoreInput,
            directory: join(root, "operation"),
            encryptionKey: archiveKey.toString("hex"),
            env,
            signal: AbortSignal.timeout(120_000),
            snapshot: async <T>(
                operation: (signal: AbortSignal) => Promise<T>,
                signal: AbortSignal,
            ) => {
                phases.push("paused");
                try {
                    return await operation(signal);
                } finally {
                    phases.push("resumed");
                }
            },
            restoring: async () => {
                phases.push("restoring");
            },
            committing: async () => {
                phases.push("committing");
            },
        };
        await t.test(
            "wrong recovery key cannot mutate destination data or files",
            async () => {
                await assert.rejects(
                    restoreArchive({
                        ...options,
                        encryptionKey: "a".repeat(64),
                    }),
                );
                assert.equal(
                    (
                        await destination.query(
                            'SELECT count(*)::int AS count FROM stash."user"',
                        )
                    ).rows[0].count,
                    0,
                );
                assert.equal(
                    await readFile(join(data, "storage", "old.txt"), "utf8"),
                    "fresh destination",
                );
                assert.deepEqual(phases, []);
            },
        );
        await t.test(
            "a failure after file installation rolls back the database and original files",
            async () => {
                await assert.rejects(
                    restoreArchive({
                        ...options,
                        committing: async () => {
                            throw new Error("injected pre-commit failure");
                        },
                    }),
                );
                assert.equal(
                    (
                        await destination.query(
                            'SELECT count(*)::int AS count FROM stash."user"',
                        )
                    ).rows[0].count,
                    0,
                );
                assert.equal(
                    await readFile(join(data, "storage", "old.txt"), "utf8"),
                    "fresh destination",
                );
                assert.equal(
                    await hasRecoveryCommit(destination, options.id),
                    false,
                );
                await assert.rejects(
                    readFile(join(data, "recovery", "files.json")),
                    { code: "ENOENT" },
                );
            },
        );
        phases.length = 0;
        const restoreStarted = performance.now();
        await restoreArchive(options);
        if (nearLimit)
            t.diagnostic(
                `Restored the verified Pro archive in ${Math.round(performance.now() - restoreStarted)} ms`,
            );
        assert.deepEqual(phases, [
            "restoring",
            "paused",
            "committing",
            "resumed",
        ]);
        assert.equal(await hasRecoveryCommit(destination, options.id), true);
        const config = (
            await destination.query(
                "SELECT redbark_api_key,is_setup_complete FROM stash.instance_config",
            )
        ).rows[0];
        assert.equal(config.redbark_api_key.slice(0, 3), "v2.");
        assert.equal(
            createEncryption(destinationKey).decrypt(config.redbark_api_key),
            secret,
        );
        assert.throws(() =>
            createEncryption(sourceKey).decrypt(config.redbark_api_key),
        );
        assert.equal(config.is_setup_complete, true);
        const browser = (
            await destination.query(
                "SELECT id,endpoint_hash,subscription FROM stash.push_subscription",
            )
        ).rows[0];
        assert.equal(browser.id, browserId);
        assert.equal(browser.endpoint_hash, browserHash);
        assert.equal(
            createEncryption(destinationKey).decrypt(browser.subscription),
            browserSecret,
        );
        await destination.query(
            "UPDATE stash.push_subscription SET last_used_at=now() WHERE id=$1",
            [browserId],
        );
        assert.equal(
            (await destination.query("SELECT units::text FROM stash.holding"))
                .rows[0].units,
            "123456.12345678",
        );
        const restoredLogo = await destination.query(
            "SELECT content, sha512 FROM stash.merchant_logo",
        );
        assert.deepEqual(restoredLogo.rows, [
            {
                content: logo,
                sha512: createHash("sha512").update(logo).digest("hex"),
            },
        ]);
        assert.deepEqual(
            (
                await destination.query(
                    "SELECT name,sha512,sha256 FROM stash.schema_migration ORDER BY name",
                )
            ).rows,
            await migrationManifest(),
        );
        assert.deepEqual(
            await readFile(join(data, "storage", "photo.webp")),
            Buffer.from([0, 1, 255, 99]),
        );
        if (expectedAttachment !== null) {
            const restored = createReadStream(
                join(data, "storage", attachment),
            );
            const digest = createHash("sha512");
            for await (const chunk of restored) digest.update(chunk);
            assert.equal(digest.digest("hex"), expectedAttachment);
        }
        await assert.rejects(readFile(join(data, "storage", "old.txt")), {
            code: "ENOENT",
        });
        assert.equal(
            await readFile(join(data, "application", "settings.json"), "utf8"),
            "restored-app-data",
        );
        assert.equal(
            await readFile(
                join(data, "application", "pro", "state.json"),
                "utf8",
            ),
            "current-pro-identity",
        );
        assert.deepEqual(
            await readdir(join(root, "operation", "resources")),
            [],
        );
        await assert.rejects(readFile(join(data, "recovery", "files.json")), {
            code: "ENOENT",
        });
        await t.test(
            "an existing account cannot be overwritten by replaying recovery",
            async () => {
                await assert.rejects(
                    restoreArchive({ ...options, id: randomUUID() }),
                );
                assert.equal(
                    (
                        await destination.query(
                            'SELECT count(*)::int AS count FROM stash."user"',
                        )
                    ).rows[0].count,
                    1,
                );
                assert.equal(
                    await hasRecoveryCommit(destination, options.id),
                    true,
                );
                assert.equal(
                    await readFile(
                        join(data, "application", "pro", "state.json"),
                        "utf8",
                    ),
                    "current-pro-identity",
                );
            },
        );
    } finally {
        await capture?.close();
        for (const client of clients) await client.end();
        for (const name of names)
            await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH(FORCE)`);
        await admin.end();
        await rm(root, { recursive: true, force: true });
    }
});
