import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
    mkdir,
    mkdtemp,
    readdir,
    readFile,
    rm,
    rmdir,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { gzipSync } from "node:zlib";

import type { RecoveryStatus } from "@repo/setup/recovery";

import { ProError } from "../../src/services/pro/errors.js";
import { createRecoveryService } from "../../src/services/recovery/service.js";

const token = "b".repeat(64);
const key = "c".repeat(64);
const signal = () => AbortSignal.timeout(10_000);
type Service = ReturnType<typeof createRecoveryService>;
const terminal = async (service: Service): Promise<RecoveryStatus> => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
        const result = await service.status(token, signal());
        if (
            result &&
            ["completed", "failed", "cancelled"].includes(result.phase)
        )
            return result;
        await delay(5);
    }
    throw new Error("Recovery did not settle");
};
const fixture = async (
    t: { after(fn: () => Promise<void>): void },
    overrides: Partial<Parameters<typeof createRecoveryService>[0]> = {},
) => {
    const data = await mkdtemp(join(tmpdir(), "stash-recovery-service-"));
    const env = {
        STASH_DATA_DIR: data,
        STASH_ENCRYPTION_KEY: "a".repeat(64),
        DATABASE_URL: "postgres://owner:private@localhost/stash",
        MIGRATION_DATABASE_URL: "postgres://owner:private@localhost/stash",
    };
    const options: Parameters<typeof createRecoveryService>[0] = {
        env,
        supported: () => true,
        firstRun: async () => true,
        snapshot: (operation, operationSignal) => operation(operationSignal),
        pro: {
            activate: async () => {
                throw new Error("unexpected activation");
            },
            getRemoteBackup: async () => null,
            downloadRemote: async () => {
                throw new Error("unexpected download");
            },
        },
        restore: async () => ({ cleanupRequired: false }),
        ...overrides,
    };
    const service = createRecoveryService(options);
    t.after(async () => {
        await service.close();
        await rm(data, { recursive: true, force: true });
    });
    await service.initialize(signal());
    return { data, options, service };
};

test("recovery diagnostics retain the original failure and operation stage without exposing it in status", async (t) => {
    const failure = new Error("database reconstruction failed", {
        cause: Object.assign(new Error("constraint could not be restored"), {
            code: "23503",
        }),
    });
    const reports: unknown[][] = [];
    const f = await fixture(t, {
        restore: async () => {
            throw failure;
        },
        report: (...args) => {
            reports.push(args);
        },
    });
    const admitted = await f.service.begin(
        { source: "upload", encryptionKey: "", archiveSize: 4 },
        token,
        signal(),
    );
    await f.service.upload(token, Readable.from(Buffer.from("data")), signal());
    const status = await terminal(f.service);
    await f.service.close();
    assert.equal(status.phase, "failed");
    assert.doesNotMatch(JSON.stringify(status), /reconstruction|constraint/);
    const report = reports.find((entry) => entry[1] === failure);
    assert.ok(report);
    assert.deepEqual(report[2], {
        operationId: admitted.id,
        source: "upload",
        stage: "validating",
        commitStarted: false,
    });
});

test("legacy uploads only expose a sealed replay across a split gzip header", async (t) => {
    const bytes = gzipSync("historical backup contents");
    const f = await fixture(t, {
        restore: async (options) => {
            assert.deepEqual(await readdir(options.directory), []);
            assert(typeof options.source !== "string");
            assert.equal(options.source.encryption, "none");
            assert.deepEqual(await buffer(options.source.stream()), bytes);
            return { cleanupRequired: false };
        },
    });
    await f.service.begin(
        { source: "upload", encryptionKey: "", archiveSize: bytes.length },
        token,
        signal(),
    );
    await f.service.upload(
        token,
        Readable.from([
            bytes.subarray(0, 1),
            bytes.subarray(1, 2),
            bytes.subarray(2),
        ]),
        signal(),
    );
    assert.equal((await terminal(f.service)).phase, "completed");
});

test("admission is cookie-owned and idempotent, streams exact bytes, and persists no keys", async (t) => {
    const bytes = Buffer.from("private archive bytes");
    let restoreStarted = false;
    let finish: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
        finish = resolve;
    });
    const f = await fixture(t, {
        restore: async (options) => {
            restoreStarted = true;
            assert(typeof options.source !== "string");
            assert.equal(options.source.encryption, "none");
            assert.deepEqual(await buffer(options.source.stream()), bytes);
            assert.equal(options.encryptionKey, key);
            await options.restoring();
            await pending;
            await options.committing();
            return { cleanupRequired: false };
        },
    });
    const admitted = await f.service.begin(
        { source: "upload", encryptionKey: key, archiveSize: bytes.length },
        token,
        signal(),
    );
    assert.equal(
        (
            await f.service.begin(
                {
                    source: "upload",
                    encryptionKey: key,
                    archiveSize: bytes.length,
                },
                token,
                signal(),
            )
        ).id,
        admitted.id,
    );
    assert.equal(await f.service.status("d".repeat(64), signal()), null);
    await assert.rejects(
        f.service.begin(
            { source: "upload", encryptionKey: key, archiveSize: bytes.length },
            "d".repeat(64),
            signal(),
        ),
        { code: "busy" },
    );
    const stream = new PassThrough();
    const upload = f.service.upload(token, stream, signal());
    stream.write(bytes.subarray(0, 4));
    while ((await f.service.status(token, signal()))?.bytesReceived === 0)
        await delay(1);
    assert.equal(restoreStarted, false);
    stream.end(bytes.subarray(4));
    assert.equal((await upload).phase, "validating");
    const record = await readFile(
        join(f.data, "recovery", "operation.json"),
        "utf8",
    );
    assert.equal(record.includes(token), false);
    assert.equal(record.includes(key), false);
    assert.equal(record.includes(bytes.toString()), false);
    finish();
    assert.equal((await terminal(f.service)).phase, "completed");
    await f.service.close();
    const reopened = createRecoveryService(f.options);
    t.after(() => reopened.close());
    await reopened.initialize(signal());
    assert.equal((await reopened.status(token, signal()))?.phase, "completed");
    const stored = JSON.parse(record);
    assert.equal(stored.version, 3);
    assert.equal(
        stored.binding,
        createHash("sha512").update("localhost:5432/stash").digest("hex"),
    );
    assert.equal(
        stored.tokenHash,
        createHash("sha512").update(token).digest("hex"),
    );
});

test("upload overrun, truncation and disconnect never reach restore", async (t) => {
    for (const kind of ["overrun", "short", "disconnect"] as const) {
        await t.test(kind, async (sub) => {
            const f = await fixture(sub, {
                restore: async () =>
                    assert.fail("Invalid input reached restore"),
            });
            await f.service.begin(
                { source: "upload", encryptionKey: "", archiveSize: 10 },
                token,
                signal(),
            );
            const abort = new AbortController();
            const stream = new PassThrough();
            const upload = f.service.upload(token, stream, abort.signal);
            const rejected = assert.rejects(upload);
            if (kind === "overrun") stream.end(Buffer.alloc(11));
            else if (kind === "short") stream.end(Buffer.alloc(9));
            else {
                stream.write(Buffer.alloc(3));
                abort.abort();
            }
            await rejected;
            const status = await terminal(f.service);
            assert.equal(
                status.errorCode,
                kind === "overrun"
                    ? "too_large"
                    : kind === "short"
                      ? "invalid_backup"
                      : "cancelled",
            );
        });
    }
});

test("cancellation stops a waiting upload and cannot falsely cancel after commit starts", async (t) => {
    const f = await fixture(t);
    await f.service.begin(
        { source: "upload", encryptionKey: key, archiveSize: 10 },
        token,
        signal(),
    );
    assert.equal((await f.service.cancel(token, signal())).phase, "cancelling");
    assert.equal((await terminal(f.service)).phase, "cancelled");
    const g = await fixture(t, {
        restore: async (options) => {
            await options.restoring();
            await options.committing();
            const progress = await g.service.cancel(token, signal());
            assert.equal(progress.phase, "restoring");
            assert.equal(options.signal.aborted, false);
            return { cleanupRequired: false };
        },
    });
    await g.service.begin(
        { source: "upload", encryptionKey: key, archiveSize: 4 },
        token,
        signal(),
    );
    await g.service.upload(token, Readable.from(Buffer.from("data")), signal());
    assert.equal((await terminal(g.service)).phase, "completed");
});

test("restart cleans interrupted uploads and closes new admission on configured instances", async (t) => {
    const f = await fixture(t);
    const started = await f.service.begin(
        { source: "upload", encryptionKey: key, archiveSize: 10 },
        token,
        signal(),
    );
    const metadata = join(f.data, "recovery", "operation.json");
    const record = JSON.parse(await readFile(metadata, "utf8"));
    await f.service.close();
    record.version = 1;
    record.binding = createHash("sha256")
        .update("localhost:5432/stash")
        .digest("hex");
    record.tokenHash = createHash("sha256").update(token).digest("hex");
    record.status.phase = "receiving";
    const partial = join(f.data, "recovery", "operations", started.id);
    await mkdir(partial, { recursive: true });
    await writeFile(join(partial, "input.stashbackup"), "partial");
    await writeFile(metadata, JSON.stringify(record));
    const reopened = createRecoveryService({
        ...f.options,
        firstRun: async () => false,
    });
    t.after(() => reopened.close());
    await reopened.initialize(signal());
    assert.equal(
        (await reopened.status(token, signal()))?.errorCode,
        "cancelled",
    );
    assert.equal(await reopened.status("d".repeat(64), signal()), null);
    await assert.rejects(readFile(join(partial, "input.stashbackup")), {
        code: "ENOENT",
    });
    await assert.rejects(
        reopened.begin(
            { source: "upload", encryptionKey: key, archiveSize: 10 },
            token,
            signal(),
        ),
        { code: "configured" },
    );

    // The intermediate format used SHA-512 for the owner with a SHA-256 binding.
    await reopened.close();
    await writeFile(
        metadata,
        JSON.stringify({
            ...record,
            version: 2,
            tokenHash: createHash("sha512").update(token).digest("hex"),
        }),
    );
    const intermediate = createRecoveryService(f.options);
    t.after(() => intermediate.close());
    await intermediate.initialize(signal());
    assert.equal((await intermediate.status(token, signal()))?.id, started.id);
});

test("Pro recovery activates the supplied key, checks capacity and passes verified download metadata", async (t) => {
    const bytes = Buffer.from("remote archive");
    const remote = {
        backupId: "11111111-1111-4111-8111-111111111111",
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        encryption: "none" as const,
        recoveryKeyId: null,
        archiveFormat: 1 as const,
        appVersion: "1",
        sourceCommit: null,
        postgresVersion: "18",
        completedAt: new Date().toISOString(),
    };
    const order: string[] = [];
    const productKey = "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA";
    const f = await fixture(t, {
        pro: {
            activate: async (value) => {
                assert.equal(value, productKey);
                order.push("activate");
                return {
                    state: "active",
                    instanceId: "instance",
                    features: [
                        "market_data",
                        "remote_backups",
                        "uptime_monitoring",
                    ],
                    subscriptionStatus: "active",
                    lastConfirmedAt: null,
                    lastCheckedAt: null,
                    retryAt: null,
                    issue: null,
                };
            },
            getRemoteBackup: async () => {
                order.push("metadata");
                return remote;
            },
            downloadRemote: async (receive) => {
                order.push("download");
                assert(typeof receive !== "string");
                await receive(Readable.from(bytes), remote, signal());
                return remote;
            },
        },
        restore: async (options) => {
            order.push("restore");
            assert.deepEqual(options.expected, remote);
            assert.deepEqual(await readdir(options.directory), []);
            assert(typeof options.source !== "string");
            assert.equal(options.source.encryption, "none");
            assert.deepEqual(await buffer(options.source.stream()), bytes);
            return { cleanupRequired: false };
        },
    });
    await f.service.begin(
        { source: "pro", encryptionKey: "", productKey },
        token,
        signal(),
    );
    assert.equal((await terminal(f.service)).phase, "completed");
    assert.deepEqual(order, ["activate", "metadata", "download", "restore"]);
    assert.equal(
        (
            await readFile(join(f.data, "recovery", "operation.json"), "utf8")
        ).includes(productKey),
        false,
    );
});

test("Pro recovery exposes the fixed TLS failure without internal certificate details", async (t) => {
    const f = await fixture(t, {
        pro: {
            activate: async () => {
                throw new ProError("pro_tls_failed", undefined, undefined, {
                    cause: new Error("internal certificate details"),
                });
            },
            getRemoteBackup: async () => null,
            downloadRemote: async () => {
                assert.fail("A failed TLS connection cannot reach download");
            },
        },
    });
    await f.service.begin(
        {
            source: "pro",
            encryptionKey: "",
            productKey: "AAAAA-AAAAA-AAAAA-AAAAA-AAAAA",
        },
        token,
        signal(),
    );
    const status = await terminal(f.service);
    assert.equal(status.phase, "failed");
    assert.equal(status.errorCode, "pro_tls_failed");
    assert.doesNotMatch(JSON.stringify(status), /internal certificate details/);
});

test("a second initialized manager cannot replace a durable operation whose resource cleanup failed", async (t) => {
    const f = await fixture(t, {
        restore: async (options) => {
            const resources = join(options.directory, "resources");
            await mkdir(resources);
            await writeFile(join(resources, "unrecognized.json"), "{}");
            throw new Error("Recovery resource journal needs attention");
        },
    });
    const other = createRecoveryService(f.options);
    t.after(() => other.close());
    // Both processes cache the empty state before either publishes an operation.
    await other.initialize(signal());
    const first = await f.service.begin(
        { source: "upload", encryptionKey: "", archiveSize: 4 },
        token,
        signal(),
    );
    await f.service.upload(token, Readable.from(Buffer.from("data")), signal());
    await f.service.close();
    const metadata = join(f.data, "recovery", "operation.json");
    const saved = await readFile(metadata, "utf8");
    assert.equal(JSON.parse(saved).status.id, first.id);

    await assert.rejects(
        other.begin(
            { source: "upload", encryptionKey: "", archiveSize: 4 },
            "d".repeat(64),
            signal(),
        ),
    );
    await other.close();
    assert.equal(await readFile(metadata, "utf8"), saved);
    assert.equal(
        await readFile(
            join(
                f.data,
                "recovery",
                "operations",
                first.id,
                "resources",
                "unrecognized.json",
            ),
            "utf8",
        ),
        "{}",
        "Failed cleanup retains its durable pointer and resource journal",
    );
});

test("a proven restore remains completed when isolated resource cleanup needs attention", async (t) => {
    const reports: string[] = [];
    const f = await fixture(t, {
        report: (code) => reports.push(code),
        restore: async (options) => {
            await options.restoring();
            await options.committing();
            const resources = join(options.directory, "resources");
            await mkdir(resources);
            await writeFile(join(resources, "unrecognized.json"), "{}");
            return { cleanupRequired: true };
        },
    });
    await f.service.begin(
        { source: "upload", encryptionKey: "", archiveSize: 4 },
        token,
        signal(),
    );
    await f.service.upload(token, Readable.from(Buffer.from("data")), signal());
    const complete = await terminal(f.service);
    await f.service.close();
    assert.equal(complete.phase, "completed");
    assert.equal(complete.errorCode, undefined);
    const saved = JSON.parse(
        await readFile(join(f.data, "recovery", "operation.json"), "utf8"),
    );
    assert.equal(saved.status.phase, "completed");
    assert.equal(saved.status.errorCode, undefined);
    assert.equal(saved.commitStarted, true);
    assert.ok(reports.includes("storage_unavailable"));
});

test("ordinary cancellation permits a new operation with the same browser token after settlement", async (t) => {
    const f = await fixture(t);
    const input = {
        source: "upload" as const,
        encryptionKey: "",
        archiveSize: 4,
    };
    const first = await f.service.begin(input, token, signal());
    await f.service.cancel(token, signal());
    assert.equal((await terminal(f.service)).phase, "cancelled");

    // Terminal status can be observed while final journal cleanup still owns the lock.
    let next = first;
    const deadline = Date.now() + 5000;
    while (next.id === first.id && Date.now() < deadline) {
        await delay(5);
        next = await f.service.begin(input, token, signal());
    }
    assert.notEqual(next.id, first.id);
    assert.equal(next.phase, "awaiting_upload");
});

test("cancellation cannot hide a later lock loss or overwrite another manager's durable intent", {
    timeout: 20_000,
}, async (t) => {
    let entered = () => {};
    let release = () => {};
    const started = new Promise<void>((resolve) => {
        entered = resolve;
    });
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    const f = await fixture(t, {
        restore: async (options) => {
            await options.restoring();
            entered();
            // Resource cleanup can outlive cancellation; the lock must still be independently observed.
            await held;
            throw new Error("Cancelled restore cleanup settled");
        },
    });
    const other = createRecoveryService(f.options);
    t.after(() => other.close());
    await other.initialize(signal());
    try {
        const input = {
            source: "upload" as const,
            encryptionKey: "",
            archiveSize: 4,
        };
        await f.service.begin(input, token, signal());
        await f.service.upload(
            token,
            Readable.from(Buffer.from("data")),
            signal(),
        );
        await started;
        await f.service.cancel(token, signal());

        // Remove only the empty fixture lock directory, then let the second real manager take ownership.
        await rmdir(join(f.data, "recovery", ".operation.lock"));
        const next = await other.begin(input, "d".repeat(64), signal());
        await delay(11_000);
        release();
        await f.service.close();
        const saved = JSON.parse(
            await readFile(join(f.data, "recovery", "operation.json"), "utf8"),
        );
        assert.equal(
            saved.status.id,
            next.id,
            "A cancelled former owner cannot replace the new owner's record",
        );
        assert.equal(saved.status.phase, "awaiting_upload");
    } finally {
        release();
        await f.service.close();
        await other.close();
    }
});
