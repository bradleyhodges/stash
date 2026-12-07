import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fsPromises, {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    symlink,
    writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, type Writable } from "node:stream";
import { text } from "node:stream/consumers";
import { pipeline } from "node:stream/promises";
import { type TestContext, test } from "node:test";
import { sanitizeJobResult } from "@repo/database/jobs/result";
import type { LogDetails } from "@repo/observability/log-record";
import { MAX_RECOVERY_UPLOAD_BYTES } from "@repo/setup/recovery";
import { createBackupJob } from "../../src/services/backups/jobs.js";
import {
    type BackupServiceOptions,
    createBackupService,
} from "../../src/services/backups/service.js";
import { ProError } from "../../src/services/pro/errors.js";

interface BackupFixture {
    root: string;
    directory: string;
    service: ReturnType<typeof createBackupService>;
    options: BackupServiceOptions;
    failures: LogDetails[];
}

/**
 * Create a backup service backed by test-owned roots and a synthetic dump stream.
 *
 * @param t - Owns service shutdown and directory cleanup.
 *
 * @returns The service, injectable options and captured diagnostics.
 */
const fixture = async (t: TestContext): Promise<BackupFixture> => {
    const root = await mkdtemp(join(tmpdir(), "stash-backup-service-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const applicationDirectory = join(root, "application");
    const storageDirectory = join(root, "storage");
    const directory = join(root, "backups");

    await mkdir(applicationDirectory);
    await mkdir(storageDirectory);
    await writeFile(join(storageDirectory, "logo.webp"), "image");

    let time = Date.parse("2026-10-28T10:00:00Z");
    const failures: LogDetails[] = [];
    const options: BackupServiceOptions = {
        directory,
        applicationDirectory,
        storageDirectory,
        encryptionKey: () => "a1".repeat(32),
        clock: () => time++,
        manifest: async () => ({
            appVersion: "1.0.0",
            sourceCommit: null,
            postgresVersion: "18.0",
        }),
        snapshot: async <T>(
            operation: (signal: AbortSignal) => Promise<T>,
            signal: AbortSignal,
        ) => operation(signal),
        dump: (output: Writable) =>
            pipeline(Readable.from(["PGDMP-fixture"]), output),
        validateDump: async () => {},
        reportFailure: (details: LogDetails) => {
            failures.push(details);
        },
    };

    const service = createBackupService(options);
    t.after(() => service.close());

    return { root, directory, service, options, failures };
};

test("backup output and captured roots must be disjoint, including directory aliases", async (t) => {
    const f = await fixture(t);
    const alias = join(f.root, "storage-alias");
    await symlink(f.options.storageDirectory, alias, "junction");
    for (const directory of [
        f.root,
        f.options.storageDirectory,
        join(f.options.applicationDirectory, "backups"),
        join(alias, "backups"),
    ])
        assert.throws(
            () => createBackupService({ ...f.options, directory }),
            /directories must be separate/,
        );

    assert.throws(
        () =>
            createBackupService({
                ...f.options,
                applicationDirectory: join(f.options.storageDirectory, "app"),
            }),
        /directories must be separate/,
    );
    assert.deepEqual(await readdir(f.options.storageDirectory), ["logo.webp"]);
    assert.deepEqual(await readdir(f.options.applicationDirectory), []);
});

test("encryption defaults on and cannot create an encrypted backup without a generated recovery key", async (t) => {
    const f = await fixture(t);
    assert.equal((await f.service.settings()).encryption, true);
    await assert.rejects(f.service.create(), /recovery key/i);
    assert.deepEqual(await f.service.list(), []);
    const key = await f.service.recoveryKey();
    assert.equal(key.key.length, 64);
    assert.equal(key.version, 2);
    assert.equal(
        key.id,
        createHash("sha512")
            .update(Buffer.from(key.key, "hex"))
            .digest("hex")
            .slice(0, 64),
    );
    assert.deepEqual(await f.service.recoveryKey(), key);
    const stored = await readFile(join(f.directory, "recovery.json"), "utf8");
    const envelope = JSON.parse(stored);
    assert.equal(typeof envelope, "string");
    assert.equal(envelope.slice(0, 3), "v2.");
    assert.equal(stored.includes(key.key), false);
    const result = await f.service.create();
    assert.equal(result.backup.encryption, "ml-kem-1024-chacha20-poly1305");
    assert.equal(
        JSON.stringify(await f.service.list()).includes(key.key),
        false,
    );
    await f.service.withPreparedRestore(
        result.backup.id,
        key.key,
        async (prepared, signal) => {
            const files: string[] = [];
            await prepared.replayFiles(async (entry) => {
                files.push(`${entry.root}/${entry.path}`);
                assert.equal(await text(entry.stream), "image");
            }, signal);
            assert.deepEqual(files, ["storage/logo.webp"]);
            assert.deepEqual(prepared.instanceSecrets, {
                version: 1,
                encryptionKey: "a1".repeat(32),
            });
        },
    );
    assert.equal(
        JSON.stringify(await f.service.list()).includes("a1".repeat(32)),
        false,
    );
});

test("encrypted backup capture protects the database dump before writing it to disk", async (t) => {
    const f = await fixture(t);
    const service = createBackupService({
        ...f.options,
        snapshot: async (capture, signal) => {
            const result = await capture(signal);
            const work = join(f.directory, "work");
            const [stage] = await readdir(work);
            assert.ok(stage);
            const stagedDump = await readFile(
                join(work, stage, "database.dump"),
            );
            assert.ok(stagedDump.length > 0);
            assert.equal(
                stagedDump.includes(Buffer.from("PGDMP-fixture")),
                false,
            );
            return result;
        },
    });
    t.after(() => service.close());
    const key = await service.recoveryKey();
    const { backup } = await service.create();
    await service.withPreparedRestore(
        backup.id,
        key.key,
        async ({ databaseDump }) => {
            assert.equal(await text(databaseDump.stream()), "PGDMP-fixture");
        },
    );
});

test("a saved version 1 recovery key keeps its identity and still protects new archives", async (t) => {
    const f = await fixture(t);
    const material = Buffer.alloc(32, 0x71);
    const key = {
        version: 1,
        id: createHash("sha256").update(material).digest("hex"),
        key: material.toString("hex"),
        createdAt: "2026-10-28T10:00:00.000Z",
    };
    await f.service.settings();
    await writeFile(join(f.directory, "recovery.json"), JSON.stringify(key), {
        mode: 0o600,
    });

    await f.service.initialize(AbortSignal.timeout(5000));
    const protectedKey = await readFile(
        join(f.directory, "recovery.json"),
        "utf8",
    );
    assert.equal(typeof JSON.parse(protectedKey), "string");
    assert.equal(protectedKey.includes(key.key), false);
    await f.service.initialize(AbortSignal.timeout(5000));
    assert.equal(
        await readFile(join(f.directory, "recovery.json"), "utf8"),
        protectedKey,
    );
    assert.deepEqual(await f.service.recoveryKey(), key);
    const { backup } = await f.service.create();
    await f.service.withPreparedRestore(
        backup.id,
        key.key,
        async ({ databaseDump }) => {
            assert.equal(await text(databaseDump.stream()), "PGDMP-fixture");
        },
    );

    const otherInstance = createBackupService({
        ...f.options,
        encryptionKey: () => "b2".repeat(32),
    });
    t.after(() => otherInstance.close());
    await assert.rejects(otherInstance.recoveryKey(), {
        code: "recovery_key_unavailable",
    });
    assert.equal(
        await readFile(join(f.directory, "recovery.json"), "utf8"),
        protectedKey,
    );
    await otherInstance.withPreparedRestore(
        backup.id,
        key.key,
        async ({ databaseDump }) => {
            assert.equal(await text(databaseDump.stream()), "PGDMP-fixture");
        },
    );
});

test("startup leaves an invalid legacy recovery key untouched and reports a fixed error", async (t) => {
    const f = await fixture(t);
    await f.service.settings();
    const path = join(f.directory, "recovery.json");
    for (const invalid of ["not-json-secret-recovery-key-fixture", "null"]) {
        f.failures.length = 0;
        await writeFile(path, invalid, { mode: 0o600 });

        await f.service.initialize(AbortSignal.timeout(5000));
        await assert.rejects(f.service.recoveryKey());
        assert.equal(await readFile(path, "utf8"), invalid);
        assert.deepEqual(await f.service.list(), []);
        assert.deepEqual(f.failures, [
            {
                source: "core.backups",
                operation: "backup.upgrade_recovery_key",
                code: "recovery_key_upgrade_failed",
            },
        ]);
    }
});

test("new backups exclude installation-local Pro credentials in both encryption modes", async (t) => {
    for (const encryption of [false, true])
        await t.test(encryption ? "encrypted" : "plaintext", async (child) => {
            const f = await fixture(child);
            const privateState = join(f.options.applicationDirectory, "Pro");
            await mkdir(privateState);
            await writeFile(
                join(privateState, "state.json"),
                '{"credential":"fixture-only"}',
            );
            await writeFile(
                join(f.options.applicationDirectory, "preferences.json"),
                "portable data",
            );
            const settings = await f.service.settings();
            await f.service.updateSettings(settings.revision, { encryption });
            const recoveryKey = encryption
                ? (await f.service.recoveryKey()).key
                : "";

            const { backup } = await f.service.create();
            await f.service.withPreparedRestore(
                backup.id,
                recoveryKey,
                async ({ replayFiles }, signal) => {
                    const names: string[] = [];
                    await replayFiles(async (entry) => {
                        if (entry.root === "application")
                            names.push(entry.path);
                    }, signal);
                    assert.deepEqual(names, ["preferences.json"]);
                },
            );
        });
});

test("encrypted capture stages only the native dump and the authenticated archive", async (t) => {
    const f = await fixture(t);
    const work = join(f.directory, "work");
    const service = createBackupService({
        ...f.options,
        snapshot: async <T>(
            operation: (signal: AbortSignal) => Promise<T>,
            signal: AbortSignal,
        ) => {
            const captured = await operation(signal);
            const [staging] = await readdir(work);
            const directory = join(work, staging);
            assert.deepEqual((await readdir(directory)).sort(), [
                "archive.stash",
                "database.dump",
            ]);
            const payload = await readFile(join(directory, "archive.stash"));
            assert.equal(payload.subarray(0, 8).toString("ascii"), "STASHBK2");

            return captured;
        },
    });
    t.after(() => service.close());
    await service.recoveryKey();
    const { backup } = await service.create();
    const payload = await readFile(
        join(f.directory, "archives", backup.id, "archive.stash"),
    );
    assert.equal(backup.size, payload.length);
    assert.equal(
        backup.sha512,
        createHash("sha512").update(payload).digest("hex"),
    );
    assert.deepEqual(await readdir(work), []);
});

test("five successful local backups survive rotation; old IDs cannot be downloaded", async (t) => {
    const f = await fixture(t);
    const settings = await f.service.settings();
    await f.service.updateSettings(settings.revision, { encryption: false });
    const ids: string[] = [];
    for (let count = 0; count < 6; count++)
        ids.push((await f.service.create()).backup.id);
    const list = await f.service.list();
    assert.equal(list.length, 5);
    assert.deepEqual(
        list.map((item) => item.id),
        ids.slice(1).reverse(),
    );
    await assert.rejects(f.service.download(ids[0]));
    await assert.rejects(f.service.download("../../outside"));
    const download = await f.service.download(ids[5]);
    const chunks = [];
    for await (const chunk of download.stream) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).length, download.metadata.size);
});

test("failed new backups preserve the previous complete archives", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    const good = await f.service.create();
    const broken = createBackupService({
        ...f.options,
        dump: async (output: Writable) => {
            output.write("partial");
            throw new Error("provider-secret");
        },
    });
    t.after(() => broken.close());
    await assert.rejects(broken.create());
    assert.deepEqual(
        (await f.service.list()).map((item) => item.id),
        [good.backup.id],
    );
    assert.deepEqual(await readdir(join(f.directory, "work")), []);
});

test("insufficient staging space preserves the prior encrypted backup during capture and archive write", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    const good = await f.service.create();
    const stored = join(
        f.directory,
        "archives",
        good.backup.id,
        "archive.stash",
    );
    const goodBytes = await readFile(stored);
    const disk = await fsPromises.statfs(f.directory, { bigint: true });

    for (const [stage, failAt] of [
        ["database_dump", 1],
        ["archive", 2],
    ] as const) {
        let checks = 0;
        t.mock.method(fsPromises, "statfs", async () => ({
            ...disk,
            bavail: ++checks >= failAt ? 0n : disk.bavail,
        }));
        syncBuiltinESMExports();
        try {
            await assert.rejects(
                f.service.create(),
                /insufficient.*disk space/i,
            );
            assert.equal(f.failures.at(-1)?.context?.stage, stage);
            assert.deepEqual(await f.service.list(), [good.backup]);
            assert.deepEqual(await readFile(stored), goodBytes);
            assert.deepEqual(await readdir(join(f.directory, "work")), []);
        } finally {
            t.mock.restoreAll();
            syncBuiltinESMExports();
        }
    }
});

test("final archive limits include encryption overhead and preserve previous backups before upload or retention", async (t) => {
    // Tar timestamps and the manifest are stable so exact byte boundaries use real archive output.
    const now = Date.parse("2026-10-28T10:00:00Z");
    t.mock.timers.enable({ apis: ["Date"], now });
    for (const encryption of [false, true])
        await t.test(encryption ? "encrypted" : "plaintext", async (child) => {
            const f = await fixture(child);
            const uploads: string[] = [];
            const options = {
                ...f.options,
                clock: () => now,
                upload: async (backup: { id: string }) => {
                    uploads.push(backup.id);
                },
            };
            const baseline = createBackupService(options);
            child.after(() => baseline.close());
            await baseline.updateSettings(1, { encryption: false });
            for (let count = 0; count < 5; count++) await baseline.create();
            const previous = await baseline.list();
            const plaintextBytes = previous[0].size;
            const previousBytes = await Promise.all(
                previous.map((backup) =>
                    readFile(
                        join(
                            f.directory,
                            "archives",
                            backup.id,
                            "archive.stash",
                        ),
                    ),
                ),
            );
            if (encryption) {
                await baseline.recoveryKey();
                await baseline.updateSettings(2, {
                    encryption: true,
                    remote: true,
                });
            }
            // Include the magic, encapsulation, nonce and authentication tag.
            const finalBytes =
                plaintextBytes + (encryption ? 8 + 1568 + 12 + 16 : 0);
            const rejectedLimits = encryption
                ? [plaintextBytes, finalBytes - 1]
                : [finalBytes - 1];
            for (const maxArchiveBytes of rejectedLimits) {
                const limited = createBackupService({
                    ...options,
                    maxArchiveBytes,
                });
                child.after(() => limited.close());
                await assert.rejects(limited.create(), /restore.*limit/i);
                assert.deepEqual(await limited.list(), previous);
                assert.deepEqual(await readdir(join(f.directory, "work")), []);
                assert.equal(uploads.length, 0);
                for (const [index, backup] of previous.entries())
                    assert.deepEqual(
                        await readFile(
                            join(
                                f.directory,
                                "archives",
                                backup.id,
                                "archive.stash",
                            ),
                        ),
                        previousBytes[index],
                    );
            }
            const exact = createBackupService({
                ...options,
                maxArchiveBytes: finalBytes,
            });
            child.after(() => exact.close());
            const accepted = await exact.create();
            assert.equal(accepted.backup.size, finalBytes);
            assert.equal(
                accepted.remote,
                encryption ? "uploaded" : "not_requested",
            );
            assert.equal(uploads.length, encryption ? 1 : 0);
            const retained = await exact.list();
            assert.equal(retained.length, 5);
            assert.equal(retained[0].id, accepted.backup.id);
            assert.deepEqual(await readdir(join(f.directory, "work")), []);
        });
});

test("internal archive limits may lower but never bypass the supported recovery maximum", async (t) => {
    const f = await fixture(t);
    for (const maxArchiveBytes of [
        0,
        -1,
        1.5,
        NaN,
        Infinity,
        MAX_RECOVERY_UPLOAD_BYTES + 1,
    ])
        assert.throws(
            () => createBackupService({ ...f.options, maxArchiveBytes }),
            /archive limit/i,
        );
    const maximum = createBackupService({
        ...f.options,
        maxArchiveBytes: MAX_RECOVERY_UPLOAD_BYTES,
    });
    t.after(() => maximum.close());
    assert.equal((await maximum.settings()).encryption, true);
});

test("cross-instance writer locks prevent overlapping backups and settings changes", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    let release!: () => void, started!: () => void;
    const entered = new Promise<void>((resolve) => {
        started = resolve;
    });
    const waiting = new Promise<void>((resolve) => {
        release = resolve;
    });
    const slow = createBackupService({
        ...f.options,
        dump: async (output: Writable) => {
            started();
            await waiting;
            await pipeline(Readable.from(["PGDMP-fixture"]), output);
        },
    });
    t.after(() => slow.close());
    const creating = slow.create();
    await entered;
    try {
        await assert.rejects(f.service.create());
        await assert.rejects(
            f.service.updateSettings(1, { encryption: false }),
        );
    } finally {
        release();
    }
    await creating;
});

test("settings reject stale updates and remote failure preserves a local backup", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    await f.service.updateSettings(1, { remote: true });
    await assert.rejects(
        f.service.updateSettings(1, { encryption: true }),
        /changed/,
    );
    const result = await f.service.create();
    assert.equal(result.remote, "failed");
    assert.equal((await f.service.list()).length, 1);
    assert.equal(f.failures[0]?.operation, "backup.upload");
    assert.equal(f.failures[0]?.context?.backupId, result.backup.id);
    assert.equal(f.failures[0]?.context?.localAvailable, true);
});

test("remote backups require encryption in the effective settings", async (t) => {
    const f = await fixture(t);
    const local = await f.service.updateSettings(1, { encryption: false });
    const encryptionRequired = { code: "remote_encryption_required" };
    await assert.rejects(
        f.service.updateSettings(local.revision, { remote: true }),
        encryptionRequired,
    );
    assert.equal((await f.service.settings()).revision, local.revision);

    const managed = createBackupService({
        ...f.options,
        overrides: { encryption: false },
    });
    t.after(() => managed.close());
    await assert.rejects(
        managed.updateSettings(local.revision, { remote: true }),
        encryptionRequired,
    );

    const remote = await f.service.updateSettings(local.revision, {
        encryption: true,
        remote: true,
    });
    await assert.rejects(
        f.service.updateSettings(remote.revision, { encryption: false }),
        encryptionRequired,
    );
    assert.equal((await f.service.settings()).encryption, true);
    assert.equal(
        (
            await f.service.updateSettings(remote.revision, {
                encryption: false,
                remote: false,
            })
        ).encryption,
        false,
    );
});

test("legacy settings and environment overrides cannot send a plaintext archive to the uploader", async (t) => {
    for (const fromEnvironment of [false, true]) {
        await t.test(
            fromEnvironment ? "environment" : "stored",
            async (child) => {
                const f = await fixture(child);
                const upload = child.mock.fn(async () => {});
                await f.service.updateSettings(1, { encryption: false });
                if (!fromEnvironment)
                    await writeFile(
                        join(f.directory, "settings.json"),
                        JSON.stringify({
                            version: 1,
                            revision: 2,
                            encryption: false,
                            remote: true,
                        }),
                        { mode: 0o600 },
                    );

                const service = createBackupService({
                    ...f.options,
                    upload,
                    ...(fromEnvironment ? { overrides: { remote: true } } : {}),
                });
                child.after(() => service.close());
                assert.equal((await service.settings()).remote, true);
                const local = await service.create();
                assert.equal(local.backup.encryption, "none");
                assert.equal(local.remote, "failed");
                assert.deepEqual(local.warnings, [
                    "remote_encryption_required",
                ]);
                assert.equal(upload.mock.callCount(), 0);

                await service.recoveryKey();
                await service.updateSettings(2, { encryption: true });
                const resumed = await service.create();
                assert.equal(resumed.remote, "uploaded");
                assert.equal(
                    resumed.backup.encryption,
                    "ml-kem-1024-chacha20-poly1305",
                );
                assert.equal(upload.mock.callCount(), 1);
            },
        );
    }
});

test("remote failure retains its cause in diagnostics while the local archive and result stay usable", async (t) => {
    const f = await fixture(t);
    const remoteError = new Error("Remote upload rejected", {
        cause: Object.assign(
            new Error("connect postgres://admin:private-secret@db/failed"),
            { code: "ECONNRESET" },
        ),
    });
    const service = createBackupService({
        ...f.options,
        upload: async () => {
            throw remoteError;
        },
    });
    t.after(() => service.close());
    await service.recoveryKey();
    await service.updateSettings(1, { remote: true });
    const result = await service.create(undefined, { runId: "backup-job-123" });
    assert.deepEqual(result.warnings, ["remote_failed"]);
    assert.equal(result.remote, "failed");
    assert.equal(f.failures[0]?.error?.message, remoteError.message);
    assert.equal(f.failures[0]?.context?.runId, "backup-job-123");
    assert.equal(f.failures[0]?.context?.fallback, "local_backup");
    assert.equal(
        (f.failures[0]?.error?.cause as { code: string } | undefined)?.code,
        "ECONNRESET",
    );
    assert.doesNotMatch(JSON.stringify(f.failures), /private-secret/);
    assert.doesNotMatch(
        JSON.stringify(result),
        /Remote upload rejected|ECONNRESET/,
    );
    const download = await service.download(result.backup.id);
    for await (const _chunk of download.stream) {
        /* Drain the verified archive. */
    }
});

test("an over-limit upload records a partial run with a downloadable encrypted local archive", async (t) => {
    const f = await fixture(t);
    const service = createBackupService({
        ...f.options,
        upload: async () => {
            throw new ProError("payload_too_large");
        },
    });
    t.after(() => service.close());
    await service.recoveryKey();
    await service.updateSettings(1, { remote: true });

    const result = await createBackupJob(service).run({
        signal: new AbortController().signal,
        runId: "oversized-backup",
    });
    assert.deepEqual(sanitizeJobResult(result), {
        status: "partial",
        counts: { processed: 1, succeeded: 1, failed: 1 },
        errorCode: "remote_archive_too_large",
    });
    const [local] = await service.list();
    assert.equal(local.encryption, "ml-kem-1024-chacha20-poly1305");
    const archive = await service.download(local.id);
    let bytes = 0;
    for await (const chunk of archive.stream) bytes += chunk.length;
    assert.equal(bytes, local.size);
});

test("a Pro TLS error records the fixed reason and retains the local archive", async (t) => {
    const f = await fixture(t);
    const service = createBackupService({
        ...f.options,
        upload: async () => {
            throw new ProError("pro_tls_failed");
        },
    });
    t.after(() => service.close());
    await service.recoveryKey();
    await service.updateSettings(1, { remote: true });

    const result = await createBackupJob(service).run({
        signal: new AbortController().signal,
        runId: "backup-tls-failed",
    });
    assert.deepEqual(sanitizeJobResult(result), {
        status: "partial",
        counts: { processed: 1, succeeded: 1, failed: 1 },
        errorCode: "pro_tls_failed",
    });
    const [local] = await service.list();
    assert.equal(local.encryption, "ml-kem-1024-chacha20-poly1305");
});

test("retention failure records its filesystem cause and keeps the new local backup", async (t) => {
    const f = await fixture(t);
    await f.service.updateSettings(1, { encryption: false });
    for (let index = 0; index < 5; index++) await f.service.create();
    const original = fsPromises.rm;
    t.mock.method(
        fsPromises,
        "rm",
        async (...args: Parameters<typeof original>) => {
            if (String(args[0]).includes("archives"))
                throw Object.assign(new Error("archive removal denied"), {
                    code: "EACCES",
                });

            return original(...args);
        },
    );
    syncBuiltinESMExports();
    try {
        const result = await f.service.create();
        assert.deepEqual(result.warnings, ["retention_failed"]);
        assert.equal((await f.service.list()).length, 6);
        assert.equal(f.failures[0]?.operation, "backup.retention");
        assert.equal(f.failures[0]?.error?.code, "EACCES");
        assert.equal(f.failures[0]?.context?.backupId, result.backup.id);
    } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    }
});

test("wrong restore keys leave no staging contents and shutdown cancels work", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    const result = await f.service.create();
    await assert.rejects(
        f.service.withPreparedRestore(
            result.backup.id,
            "0".repeat(64),
            async () => {},
        ),
    );
    assert.deepEqual(await readdir(join(f.directory, "work")), []);
    await f.service.close();
    await assert.rejects(f.service.create());
});

test("startup removes abandoned backup and restore staging", async (t) => {
    const f = await fixture(t);
    const work = join(f.directory, "work");
    for (const name of ["create-Abc123", "restore-Abc123", "unrelated"]) {
        const directory = join(work, name);
        await mkdir(directory, { recursive: true });
        await writeFile(join(directory, "temporary.txt"), "test contents");
    }
    await f.service.initialize(new AbortController().signal);
    assert.deepEqual(await readdir(work), ["unrelated"]);
});

test("shutdown aborts an active dump, waits for cleanup and releases the writer lock", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    let started!: () => void;
    const entered = new Promise<void>((resolve) => {
        started = resolve;
    });
    const slow = createBackupService({
        ...f.options,
        dump: async (
            output: Writable,
            _working: string,
            signal: AbortSignal,
        ) => {
            output.write("partial");
            started();
            await new Promise<void>((_resolve, reject) =>
                signal.addEventListener("abort", () => reject(signal.reason), {
                    once: true,
                }),
            );
        },
    });
    const rejected = assert.rejects(slow.create());
    await entered;
    await slow.close();
    await rejected;
    assert.deepEqual(await readdir(join(f.directory, "work")), []);
    assert.equal(
        (await f.service.create()).backup.encryption,
        "ml-kem-1024-chacha20-poly1305",
    );
});

test("restart preserves key material and retention follows creation order despite clock changes", async (t) => {
    const f = await fixture(t);
    const key = await f.service.recoveryKey();
    const ids = [(await f.service.create()).backup.id];
    const restarted = createBackupService({
        ...f.options,
        clock: () => Date.parse("2025-01-01T00:00:00Z"),
    });
    t.after(() => restarted.close());
    assert.deepEqual(await restarted.recoveryKey(), key);
    for (let index = 0; index < 5; index++)
        ids.push((await restarted.create()).backup.id);
    assert.deepEqual(
        (await restarted.list()).map((item) => item.id),
        ids.slice(1).reverse(),
    );
});

test("explicit false environment overrides remain authoritative and cannot be edited", async (t) => {
    const f = await fixture(t);
    const managed = createBackupService({
        ...f.options,
        overrides: { encryption: false, remote: false },
    });
    t.after(() => managed.close());
    assert.equal((await managed.settings()).encryption, false);
    await assert.rejects(
        managed.updateSettings(1, { encryption: true }),
        /environment/,
    );
    assert.equal((await managed.create()).backup.encryption, "none");
});

test("editing an unmanaged setting does not persist temporary environment overrides", async (t) => {
    const f = await fixture(t);
    await f.service.updateSettings(1, { encryption: false });
    const managed = createBackupService({
        ...f.options,
        overrides: { encryption: true },
    });
    t.after(() => managed.close());
    await managed.updateSettings(2, { remote: true });
    assert.equal((await managed.settings()).encryption, true);
    assert.equal((await f.service.settings()).encryption, false);
    assert.equal((await f.service.settings()).remote, true);
});

test("cancellation at the end of restore validation removes all plaintext staging", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    const backup = await f.service.create();
    const key = await f.service.recoveryKey();
    const controller = new AbortController();
    const cancelled = createBackupService({
        ...f.options,
        validateDump: async () => {
            controller.abort();
        },
    });
    t.after(() => cancelled.close());
    await assert.rejects(
        cancelled.withPreparedRestore(
            backup.backup.id,
            key.key,
            async () => {},
            controller.signal,
        ),
    );
    assert.deepEqual(await readdir(join(f.directory, "work")), []);
});

test("shutdown cannot return a live stream from a download still opening its file", async (t) => {
    const f = await fixture(t);
    await f.service.updateSettings(1, { encryption: false });
    const backup = await f.service.create();
    let entered!: () => void, release!: () => void;
    const started = new Promise<void>((resolve) => {
        entered = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
        release = resolve;
    });
    const original = fsPromises.open;
    t.mock.method(
        fsPromises,
        "open",
        async (...args: Parameters<typeof original>) => {
            if (args[0].toString().endsWith("archive.stash")) {
                entered();
                await blocked;
            }

            return original(...args);
        },
    );
    syncBuiltinESMExports();
    t.after(() => {
        t.mock.restoreAll();
        syncBuiltinESMExports();
    });
    const download = f.service.download(backup.backup.id);
    await started;
    const closing = f.service.close();
    const rejected = assert.rejects(download);
    release();
    await rejected;
    await closing;
});

test("the next exclusive writer removes a crashed creation's private staging", async (t) => {
    const f = await fixture(t);
    await f.service.recoveryKey();
    const abandoned = join(f.directory, "work", "create-aB0123");
    await mkdir(abandoned);
    await writeFile(join(abandoned, "database.dump"), "partial-sensitive-data");
    await f.service.create();
    assert.deepEqual(await readdir(join(f.directory, "work")), []);
});
