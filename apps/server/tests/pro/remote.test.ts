import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
    mkdtemp,
    readdir,
    readFile,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import type { BackupRecord } from "../../src/services/backups/contracts.js";
import { MAX_REMOTE_BYTES } from "../../src/services/pro/remote-contracts.js";
import { createProService } from "../../src/services/pro/service.js";
import { proFixtureKey } from "./state-fixture.js";

const remoteId = "11111111-1111-4111-8111-111111111111";
const entitlement = {
    apiVersion: "1",
    instanceId: "instance_0123456789",
    entitlement: {
        status: "active",
        subscriptionStatus: "active",
        features: ["market_data", "remote_backups", "uptime_monitoring"],
        checkedAt: "2026-10-28T00:00:00Z",
    },
};
const metadata = {
    isDocker: true,
    os: "linux",
    osVersion: "6",
    sourceVersion: "1",
    sourceCommit: "abc",
    postgresVersion: "18",
};
const json = (data: unknown, status = 200) => Response.json(data, { status });
const remoteError = (code: string, status: number) =>
    json(
        {
            apiVersion: "1",
            requestId: "fixture",
            error: {
                code,
                message: "private response must never leak",
                retryable: true,
            },
        },
        status,
    );
const complete = (status = "complete") => ({
    apiVersion: "1",
    backupId: remoteId,
    status,
    completedAt: status === "complete" ? "2026-10-28T00:00:00Z" : null,
    failure: null,
});

function archive(bytes: Buffer): BackupRecord {
    return {
        version: 1,
        id: `${Date.now()}-${randomUUID()}`,
        createdAt: new Date().toISOString(),
        sequence: 1,
        size: bytes.length,
        sha512: createHash("sha512").update(bytes).digest("hex"),
        encryption: "ml-kem-1024-chacha20-poly1305",
        recoveryKeyId: "a".repeat(64),
        appVersion: "1",
        sourceCommit: "abc",
        postgresVersion: "18",
    };
}
function reservation(
    size: number,
    origin = "https://povjzlybledcbjhiqwup.supabase.co",
) {
    return {
        apiVersion: "1",
        backupId: remoteId,
        status: "pending",
        upload: {
            url: `${origin}/storage/v1/object/upload/sign/stash_backup/pro-v1/${remoteId}.stash?token=header.payload.signature`,
            method: "PUT",
            headers: {
                "Content-Type": "application/octet-stream",
                "Content-Length": String(size),
            },
            expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
    };
}

test("remote backup persists reservation before IO and resumes a lost upload response after restart", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-remote-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(256 * 1024, 7),
        path = join(directory, "archive.stash");
    await writeFile(path, bytes);
    const backup: BackupRecord = {
        version: 1,
        id: `${Date.now()}-${randomUUID()}`,
        createdAt: new Date().toISOString(),
        sequence: 1,
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        encryption: "aes-256-gcm",
        recoveryKeyId: "a".repeat(64),
        appVersion: "1",
        sourceCommit: "abc",
        postgresVersion: "18",
    };
    let now = Date.now(),
        uploaded = false,
        puts = 0,
        reservations = 0;
    let logicalId = "";
    const polls: number[] = [];
    const send: typeof fetch = async (url, init) => {
        const address = String(url);
        if (address.endsWith("/activate")) return json(entitlement);
        if (address.endsWith("/reserve")) {
            reservations++;
            const body = JSON.parse(String(init?.body));
            const saved = JSON.parse(
                await readFile(
                    join(directory, "pro", "remote", "upload.json"),
                    "utf8",
                ),
            );
            assert.equal(saved.request.requestId, body.requestId);
            logicalId = body.requestId;

            return json({
                apiVersion: "1",
                backupId: remoteId,
                status: "pending",
                upload: {
                    url: `https://povjzlybledcbjhiqwup.supabase.co/storage/v1/object/upload/sign/stash_backup/pro-v1/${remoteId}.stash?token=header.payload.signature`,
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/octet-stream",
                        "Content-Length": String(bytes.length),
                    },
                    expiresAt: new Date(now + 3600000).toISOString(),
                },
            });
        }
        if (address.includes("/storage/")) {
            puts++;
            const headers = new Headers(init?.headers);
            assert.equal(headers.get("Authorization"), null);
            assert.equal(headers.get("X-Stash-Fingerprint"), null);
            assert.equal(init?.redirect, "error");
            assert.equal(headers.get("Content-Length"), String(bytes.length));
            assert.ok(init?.signal);
            const sent = Buffer.from(
                await new Response(init?.body).arrayBuffer(),
            );
            assert.deepEqual(sent, bytes);
            uploaded = true;
            throw new Error("private signed URL token");
        }
        if (address.endsWith("/complete"))
            return uploaded
                ? json(complete("verifying"), 202)
                : remoteError("upload_incomplete", 409);
        if (address.endsWith(`/backups/${remoteId}`)) return json(complete());
        throw new Error("unexpected fixture route");
    };
    const options = {
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: send,
        clock: () => now,
        backupPollWait: async (ms: number) => {
            polls.push(ms);
            now += ms;
        },
    };
    const first = createProService(options);
    await first.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    await assert.rejects(
        first.uploadBackup(
            { ...backup, encryption: "none", recoveryKeyId: null },
            path,
        ),
        { code: "backup_encryption_required" },
    );
    assert.equal(reservations, 0);
    assert.equal(puts, 0);
    await assert.rejects(
        first.uploadBackup(backup, path),
        /temporarily unavailable/,
    );
    await first.close();
    now += 60000;
    const second = createProService(options);
    await second.uploadBackup(backup, path);
    assert.equal(puts, 1);
    assert.equal(reservations, 1);
    assert.deepEqual(polls, [5000]);
    const journal = await readFile(
        join(directory, "pro", "remote", "upload.json"),
        "utf8",
    );
    assert.ok(journal.includes(logicalId));
    assert.ok(!journal.includes("header.payload"));
    assert.ok(!journal.includes("credential"));
    assert.equal((await second.getStatus()).features.length, 3);
    await second.close();
});

test("health failure still sends an unhealthy pulse and paused state keeps status readable", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-monitor-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    let healthy: unknown;
    const service = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        health: async () => {
            throw new Error("database unavailable");
        },
        fetch: async (url, init) => {
            if (String(url).endsWith("/activate")) return json(entitlement);
            healthy = JSON.parse(String(init?.body)).healthy;

            return json({
                apiVersion: "1",
                receivedAt: new Date().toISOString(),
            });
        },
    });
    await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    await service.heartbeat();
    assert.equal(healthy, false);
    const release = await service.pause({});
    assert.equal((await service.getStatus()).state, "active");
    await assert.rejects(service.heartbeat(), /operation is in progress/);
    release();
    await service.heartbeat();
    await service.close();
});

test("lost reservation responses reuse a durable request ID and recover without uploading twice", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-reserve-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(64, 9),
        backup = archive(bytes),
        path = join(directory, "archive.stash");
    await writeFile(path, bytes);
    let now = Date.now(),
        first = true;
    const requestIds: string[] = [];
    const send: typeof fetch = async (url, init) => {
        if (String(url).endsWith("/activate")) return json(entitlement);
        if (String(url).endsWith("/reserve")) {
            requestIds.push(JSON.parse(String(init?.body)).requestId);
            if (first) {
                first = false;
                throw new Error("lost response");
            }

            return json({
                apiVersion: "1",
                backupId: remoteId,
                status: "complete",
                upload: null,
            });
        }
        assert.equal(
            String(url),
            `https://entitlements.usestash.net/v1/backups/${remoteId}`,
        );

        return json(complete());
    };
    const options = {
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: send,
        clock: () => now,
    };
    const firstService = createProService(options);
    await firstService.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    await assert.rejects(firstService.uploadBackup(backup, path));
    await firstService.close();
    now += 60000;
    const restarted = createProService(options);
    await restarted.uploadBackup(backup, path);
    await restarted.close();
    assert.equal(requestIds.length, 2);
    assert.equal(requestIds[0], requestIds[1]);
});

test("confirmed identity replacement supersedes an unfinished upload journal without touching prior remote data", async (t) => {
    for (const elapsed of [2 * 86400000, 0]) {
        const directory = await mkdtemp(join(tmpdir(), "stash-pro-identity-"));
        t.after(() => rm(directory, { recursive: true, force: true }));
        const bytes = Buffer.alloc(64, 2),
            path = join(directory, "archive.stash");
        await writeFile(path, bytes);
        let now = Date.now(),
            activeInstance = "instance_original123";
        const reservations: { id: string; auth: string | null }[] = [];
        const replacementId = "instance_replacement";
        const service = createProService({
            dataDirectory: directory,
            encryptionKey: proFixtureKey,
            metadata: async () => metadata,
            clock: () => now,
            fetch: async (url, init) => {
                const address = String(url);
                if (address.endsWith("/activate")) {
                    if (
                        JSON.parse(String(init?.body)).productKey.startsWith(
                            "B",
                        )
                    )
                        activeInstance = replacementId;

                    return json({ ...entitlement, instanceId: activeInstance });
                }
                assert.notEqual(init?.method, "DELETE");
                if (address.endsWith("/reserve")) {
                    reservations.push({
                        id: JSON.parse(String(init?.body)).requestId,
                        auth: new Headers(init?.headers).get("authorization"),
                    });
                    if (activeInstance !== replacementId)
                        throw new Error("lost original reservation response");

                    return json({
                        apiVersion: "1",
                        backupId: remoteId,
                        status: "complete",
                        upload: null,
                    });
                }
                assert.equal(
                    address,
                    `https://entitlements.usestash.net/v1/backups/${remoteId}`,
                );

                return json(complete());
            },
        });
        await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
        await assert.rejects(
            service.uploadBackup(archive(bytes), path),
            /temporarily unavailable/,
        );
        await service.activate("BBBBB-BBBBB-BBBBB-BBBBB-BBBBB");
        now += elapsed;
        await service.uploadBackup(archive(bytes), path);
        const journal = JSON.parse(
            await readFile(
                join(directory, "pro", "remote", "upload.json"),
                "utf8",
            ),
        );
        assert.equal(journal.instanceId, replacementId);
        assert.equal(journal.status, "complete");
        assert.equal(reservations.length, 2);
        assert.notEqual(reservations[0]?.id, reservations[1]?.id);
        assert.notEqual(reservations[0]?.auth, reservations[1]?.auth);
        await service.close();
    }
});

test("invalid metadata, untrusted upload grants and verification failure preserve confirmed local features", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-reject-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(64, 9),
        backup = archive(bytes),
        path = join(directory, "archive.stash");
    await writeFile(path, bytes);
    let badOrigin = true,
        requests = 0,
        now = Date.now();
    const service = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        clock: () => now,
        fetch: async (url) => {
            if (String(url).endsWith("/activate")) return json(entitlement);
            requests++;
            if (String(url).endsWith("/reserve"))
                return json(
                    reservation(
                        bytes.length,
                        badOrigin ? "https://evil.example" : undefined,
                    ),
                );
            assert.ok(String(url).endsWith("/complete"));

            return json({
                ...complete("failed"),
                failure: "verification_failed",
            });
        },
    });
    await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    await assert.rejects(
        service.uploadBackup({ ...backup, size: 0 }, path),
        /could not be read safely/,
    );
    assert.equal(requests, 0);
    await assert.rejects(
        service.uploadBackup(backup, path),
        /invalid response/,
    );
    assert.equal(requests, 1);
    now += 60000;
    badOrigin = false;
    await assert.rejects(
        service.uploadBackup(backup, path),
        /did not pass verification/,
    );
    assert.equal(requests, 2);
    await assert.rejects(
        service.uploadBackup(backup, path),
        /did not pass verification/,
    );
    assert.equal(requests, 2);
    assert.equal((await service.getStatus()).features.length, 3);
    await service.close();
});

test("an oversized remote archive cannot strand a later smaller upload", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-oversize-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const larger = archive(Buffer.alloc(4096));
    const smaller = archive(Buffer.alloc(2048));
    const path = join(directory, "archive.stash");
    const journal = join(directory, "pro", "remote", "upload.json");
    const requests: number[] = [];
    const options = {
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
            const address = String(url);
            if (address.endsWith("/activate")) return json(entitlement);
            if (address.endsWith("/reserve")) {
                const { size } = JSON.parse(String(init?.body));
                requests.push(size);
                return size > smaller.size
                    ? remoteError("payload_too_large", 413)
                    : json({
                          apiVersion: "1",
                          backupId: remoteId,
                          status: "complete",
                          upload: null,
                      });
            }
            if (address.endsWith(`/backups/${remoteId}`))
                return json(complete());
            throw new Error("Unexpected provider request");
        },
    };
    const client = createProService(options);
    t.after(() => client.close());
    await client.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    await assert.rejects(
        client.uploadBackup({ ...larger, size: MAX_REMOTE_BYTES + 1 }, path),
        { code: "payload_too_large" },
    );
    assert.deepEqual(requests, []);
    await assert.rejects(stat(journal), { code: "ENOENT" });
    await assert.rejects(client.uploadBackup(larger, path), {
        code: "payload_too_large",
    });
    await assert.rejects(client.uploadBackup(larger, path), {
        code: "payload_too_large",
    });
    assert.deepEqual(requests, [larger.size]);

    // Releases before the size check left rejected backups pending without a lease ID.
    const legacy = JSON.parse(await readFile(journal, "utf8"));
    delete legacy.failure;
    await writeFile(journal, JSON.stringify({ ...legacy, status: "pending" }));
    const restarted = createProService(options);
    t.after(() => restarted.close());
    await restarted.uploadBackup(smaller, path);
    assert.deepEqual(requests, [larger.size, larger.size, smaller.size]);
});

test("service pause aborts and drains an active upload while status remains available", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-pause-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(128 * 1024, 3),
        backup = archive(bytes),
        path = join(directory, "archive.stash");
    await writeFile(path, bytes);
    let startUpload: () => void = () => {};
    const started = new Promise<void>((resolve) => {
        startUpload = resolve;
    });
    let uploadSignal: AbortSignal | null | undefined;
    const service = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: async (url, init) => {
            const address = String(url);
            if (address.endsWith("/activate")) return json(entitlement);
            if (address.endsWith("/reserve"))
                return json(reservation(bytes.length));
            if (address.endsWith("/complete"))
                return remoteError("upload_incomplete", 409);
            uploadSignal = init?.signal;
            startUpload();

            return new Promise<Response>(() => {});
        },
    });
    await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    const uploading = service.uploadBackup(backup, path);
    const rejected = assert.rejects(uploading, /cancelled/);
    await started;
    const release = await service.pause();
    await rejected;
    assert.equal(uploadSignal?.aborted, true);
    assert.equal((await service.getStatus()).features.length, 3);
    await assert.rejects(
        service.uploadBackup(backup, path),
        /operation is in progress/,
    );
    release();
    await service.close();
});

test("service close drains a download and removes its file without waiting for provider cancellation", async (t) => {
    const directory = await mkdtemp(
        join(tmpdir(), "stash-pro-close-download-"),
    );
    t.after(() => rm(directory, { recursive: true, force: true }));
    const target = join(directory, "partial.stash");
    let releaseCancellation: () => void = () => {},
        canceled = false;
    const cancellation = new Promise<void>((resolve) => {
        releaseCancellation = resolve;
    });
    const service = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: async (url) => {
            const address = String(url);
            if (address.endsWith("/activate")) return json(entitlement);
            if (address.endsWith("/current"))
                return json({
                    apiVersion: "1",
                    backup: {
                        backupId: remoteId,
                        size: 16,
                        sha256: "0".repeat(64),
                        encryption: "none",
                        recoveryKeyId: null,
                        archiveFormat: 1,
                        appVersion: "1",
                        sourceCommit: null,
                        postgresVersion: "18",
                        completedAt: new Date().toISOString(),
                    },
                });
            if (address.endsWith("/download"))
                return json({
                    apiVersion: "1",
                    backupId: remoteId,
                    url: `https://povjzlybledcbjhiqwup.supabase.co/storage/v1/object/sign/stash_backup/pro-v1/${remoteId}.stash?token=header.payload.signature`,
                    expiresAt: new Date(Date.now() + 60000).toISOString(),
                });

            return new Response(
                new ReadableStream({
                    start(c) {
                        c.enqueue(new Uint8Array([1]));
                    },
                    cancel() {
                        canceled = true;

                        return cancellation;
                    },
                }),
                {
                    headers: {
                        "content-type": "application/octet-stream",
                        "content-length": "16",
                    },
                },
            );
        },
    });
    await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    const downloading = service.downloadRemote(target);
    const rejected = assert.rejects(downloading, /cancelled/);
    // Wait for the file to contain data so shutdown exercises the active file-owning path.
    for (let attempt = 0; ; attempt++) {
        const staging = (await readdir(directory)).find((name) =>
            name.startsWith(".download-"),
        );
        if (
            staging &&
            (await stat(join(directory, staging)).catch(() => null))?.size === 1
        )
            break;
        assert.ok(attempt < 100, "download never wrote the first byte");
        await sleep(5);
    }
    await assert.rejects(stat(target), { code: "ENOENT" });
    const closing = service.close();
    const result = await Promise.race([
        closing.then(() => "closed"),
        sleep(300, "still pending"),
    ]);
    try {
        assert.equal(result, "closed");
        await rejected;
        assert.equal(canceled, true);
        await assert.rejects(stat(target), { code: "ENOENT" });
        assert.deepEqual(
            (await readdir(directory)).filter((name) =>
                name.startsWith(".download-"),
            ),
            [],
        );
    } finally {
        releaseCancellation();
        await closing;
        await rejected;
    }
});

test("current/download methods authenticate each boundary and reject changed grants without leaking credentials", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-download-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(64, 5),
        backup = archive(bytes),
        target = join(directory, "remote.stash");
    let mismatch = true,
        revoked = false,
        gets = 0;
    const remote = {
        backupId: remoteId,
        size: backup.size,
        sha512: backup.sha512,
        encryption: backup.encryption,
        recoveryKeyId: backup.recoveryKeyId,
        archiveFormat: 1,
        appVersion: backup.appVersion,
        sourceCommit: backup.sourceCommit,
        postgresVersion: backup.postgresVersion,
        completedAt: new Date().toISOString(),
    };
    const service = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: async (url, init) => {
            const address = String(url),
                headers = new Headers(init?.headers);
            if (address.endsWith("/activate")) return json(entitlement);
            if (address.includes("entitlements.usestash.net")) {
                assert.match(
                    headers.get("Authorization") ?? "",
                    /^Bearer [a-f0-9]{64}$/,
                );
                assert.match(
                    headers.get("X-Stash-Fingerprint") ?? "",
                    /^[a-f0-9]{64}$/,
                );
                if (revoked) return remoteError("license_revoked", 403);
                if (address.endsWith("/current")) {
                    assert.equal(headers.get("X-Stash-Backup-Envelope"), "2");
                    return json({ apiVersion: "1", backup: remote });
                }
                assert.ok(address.endsWith("/download"));

                return json({
                    apiVersion: "1",
                    backupId: mismatch ? randomUUID() : remoteId,
                    url: `https://povjzlybledcbjhiqwup.supabase.co/storage/v1/object/sign/stash_backup/pro-v1/${remoteId}.stash?token=header.payload.signature`,
                    expiresAt: new Date(Date.now() + 60000).toISOString(),
                });
            }
            gets++;
            assert.equal(headers.get("Authorization"), null);

            return new Response(bytes, {
                headers: {
                    "content-type": "application/octet-stream",
                    "content-length": String(bytes.length),
                },
            });
        },
    });
    await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    assert.deepEqual(await service.getRemoteBackup(), remote);
    await assert.rejects(
        service.downloadRemote(target),
        /Another remote backup/,
    );
    assert.equal(gets, 0);
    await assert.rejects(stat(target), { code: "ENOENT" });
    mismatch = false;
    assert.deepEqual(await service.downloadRemote(target), remote);
    assert.deepEqual(await readFile(target), bytes);
    revoked = true;
    await assert.rejects(service.getRemoteBackup(), /license needs attention/);
    assert.equal((await service.getStatus()).features.length, 3);
    await service.close();
});
