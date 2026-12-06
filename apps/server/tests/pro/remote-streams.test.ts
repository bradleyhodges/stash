import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

import type { RemoteBackup } from "../../src/services/pro/remote-contracts.js";
import {
    downloadArchive,
    uploadArchive,
    validateSignedUrl,
} from "../../src/services/pro/remote-streams.js";

const id = "11111111-1111-4111-8111-111111111111";
const uploadUrl = `https://povjzlybledcbjhiqwup.supabase.co/storage/v1/object/upload/sign/stash_backup/pro-v1/${id}.stash?token=header.payload.signature`;
const downloadUrl = uploadUrl.replace("/upload/sign/", "/sign/");
test("signed capabilities reject different hosts, scopes, expired grants and extra query fields", () => {
    const now = Date.now(),
        expires = new Date(now + 60000).toISOString();
    assert.equal(
        validateSignedUrl(uploadUrl, id, "upload", expires, now).href,
        uploadUrl,
    );
    for (const url of [
        uploadUrl.replace("https:", "http:"),
        uploadUrl.replace("povjzlybledcbjhiqwup.supabase.co", "evil.example"),
        uploadUrl.replace("https://", "https://user:pass@"),
        `${uploadUrl}&next=internal`,
        `${uploadUrl}#fragment`,
        uploadUrl.replace(id, "22222222-2222-4222-8222-222222222222"),
        downloadUrl,
    ])
        assert.throws(
            () => validateSignedUrl(url, id, "upload", expires, now),
            /invalid response/,
        );
    assert.throws(() =>
        validateSignedUrl(
            uploadUrl,
            id,
            "upload",
            new Date(now - 1).toISOString(),
            now,
        ),
    );
    assert.throws(() =>
        validateSignedUrl(
            downloadUrl,
            id,
            "download",
            new Date(now + 3600000).toISOString(),
            now,
        ),
    );
});
test("real HTTP upload and download stream exact archive bytes without credential forwarding", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-remote-stream-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(1024 * 1024, 17),
        source = join(directory, "source.stash");
    await writeFile(source, bytes);
    let received = 0;
    const metadata: RemoteBackup = {
        backupId: id,
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        encryption: "none",
        recoveryKeyId: null,
        archiveFormat: 1,
        appVersion: "1",
        sourceCommit: null,
        postgresVersion: "18",
        completedAt: new Date().toISOString(),
    };
    const server = createServer(async (req, res) => {
        assert.equal(req.headers.authorization, undefined);
        assert.equal(req.headers["x-stash-fingerprint"], undefined);
        if (req.method === "PUT") {
            const hash = createHash("sha256");
            for await (const chunk of req) {
                received += chunk.length;
                hash.update(chunk);
            }
            assert.equal(hash.digest("hex"), metadata.sha256);
            res.writeHead(200, { "content-type": "application/json" });
            res.end(
                JSON.stringify({
                    Key: `stash_backup/pro-v1/${id}.stash`,
                    version: "51649927-54cb-45c5-9da8-f0b462c70b49",
                }),
            );
        } else {
            res.writeHead(200, {
                "content-type": "application/octet-stream",
                "content-length": bytes.length,
            });
            res.write(bytes.subarray(0, 10000));
            res.end(bytes.subarray(10000));
        }
    });
    await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
    );
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const send: typeof fetch = async (url, init) => {
        assert.equal(new URL(String(url)).protocol, "https:");

        return fetch(`http://127.0.0.1:${address.port}/`, init);
    };
    await uploadArchive(
        send,
        new URL(uploadUrl),
        source,
        metadata,
        new AbortController().signal,
        3000,
    );
    assert.equal(received, bytes.length);
    const target = join(directory, "download.stash");
    await downloadArchive(
        send,
        new URL(downloadUrl),
        target,
        metadata,
        new AbortController().signal,
        3000,
    );
    assert.deepEqual(await readFile(target), bytes);
    await assert.rejects(
        downloadArchive(
            send,
            new URL(downloadUrl),
            target,
            metadata,
            new AbortController().signal,
            3000,
        ),
    );
    assert.deepEqual(await readFile(target), bytes);
    await downloadArchive(
        send,
        new URL(downloadUrl),
        async (stream, expected, signal) => {
            assert.deepEqual(expected, metadata);
            assert.deepEqual(await buffer(stream), bytes);
            signal.throwIfAborted();
        },
        metadata,
        new AbortController().signal,
        3000,
    );
    await assert.rejects(
        downloadArchive(
            send,
            new URL(downloadUrl),
            async (stream) => {
                await buffer(stream);
                assert.fail("A bad checksum cannot finish the stream");
            },
            { ...metadata, sha256: "0".repeat(64) },
            new AbortController().signal,
            3000,
        ),
        { code: "backup_invalid" },
    );
    const invalid = join(directory, "invalid.stash");
    await assert.rejects(
        downloadArchive(
            send,
            new URL(downloadUrl),
            invalid,
            { ...metadata, sha256: "0".repeat(64) },
            new AbortController().signal,
            3000,
        ),
    );
    await assert.rejects(stat(invalid), { code: "ENOENT" });
});
test("stalled and cancellation-ignoring transports cannot keep file transfers alive", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-remote-stall-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(1024 * 1024, 8),
        source = join(directory, "source.stash");
    await writeFile(source, bytes);
    const expected = {
        size: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
    };
    let seenSignal: AbortSignal | null | undefined;
    await assert.rejects(
        uploadArchive(
            async (_url, init) => {
                seenSignal = init?.signal;

                return new Promise<Response>(() => {});
            },
            new URL(uploadUrl),
            source,
            expected,
            new AbortController().signal,
            30,
        ),
        /timed out/,
    );
    assert.equal(seenSignal?.aborted, true);
    const controller = new AbortController();
    let canceled = false;
    const destination = join(directory, "partial.stash");
    const task = downloadArchive(
        async () =>
            new Response(
                new ReadableStream({
                    start(c) {
                        c.enqueue(bytes.subarray(0, 100));
                    },
                    cancel() {
                        canceled = true;
                    },
                }),
                {
                    headers: {
                        "content-type": "application/octet-stream",
                        "content-length": String(bytes.length),
                    },
                },
            ),
        new URL(downloadUrl),
        destination,
        {
            ...expected,
            backupId: id,
            encryption: "none",
            recoveryKeyId: null,
            archiveFormat: 1,
            appVersion: "1",
            sourceCommit: null,
            postgresVersion: "18",
            completedAt: new Date().toISOString(),
        },
        controller.signal,
        3000,
    );
    const timer = setTimeout(() => controller.abort(), 30);
    try {
        await assert.rejects(task, /cancelled/);
        assert.ok(canceled);
        await assert.rejects(stat(destination), { code: "ENOENT" });
    } finally {
        clearTimeout(timer);
    }
});

test("a Storage duplicate upload receipt lets the client proceed to authenticated verification", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-remote-duplicate-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.from("archive bytes");
    const source = join(directory, "source.stash");
    await writeFile(source, bytes);
    const expected = {
        size: bytes.length,
        sha512: createHash("sha512").update(bytes).digest("hex"),
    };
    const upload = (error: string) =>
        uploadArchive(
            async (_url, init) => {
                await new Response(init?.body).arrayBuffer();

                return Response.json(
                    { statusCode: "409", error },
                    { status: 400 },
                );
            },
            new URL(uploadUrl),
            source,
            expected,
            new AbortController().signal,
            3000,
        );

    await upload("Duplicate");
    await assert.rejects(upload("Bad Request"), {
        code: "service_unavailable",
    });
});

test("an archive changed after capture fails its streamed checksum without publishing success", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-remote-changed-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const bytes = Buffer.alloc(128 * 1024, 8),
        source = join(directory, "source.stash");
    await writeFile(source, bytes);
    await assert.rejects(
        uploadArchive(
            async (_url, init) => {
                await new Response(init?.body).arrayBuffer();

                return Response.json({
                    Key: `stash_backup/pro-v1/${id}.stash`,
                });
            },
            new URL(uploadUrl),
            source,
            { size: bytes.length, sha256: "0".repeat(64) },
            new AbortController().signal,
            3000,
        ),
        /could not be read safely/,
    );
});

test("download deadline releases its file even when provider cancellation never acknowledges", async (t) => {
    const directory = await mkdtemp(
        join(tmpdir(), "stash-remote-uncooperative-"),
    );
    t.after(() => rm(directory, { recursive: true, force: true }));
    const destination = join(directory, "partial.stash");
    let releaseCancellation: () => void = () => {},
        canceled = false;
    const cancellation = new Promise<void>((resolve) => {
        releaseCancellation = resolve;
    });
    const task = downloadArchive(
        async () =>
            new Response(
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
            ),
        new URL(downloadUrl),
        destination,
        {
            backupId: id,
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
        new AbortController().signal,
        30,
    );
    const result = await Promise.race([
        task.then(
            () => "unexpected success",
            (error) => error as unknown,
        ),
        sleep(300, "still pending"),
    ]);
    try {
        assert.ok(
            result instanceof Error && result.message.includes("timed out"),
            String(result),
        );
        assert.equal(canceled, true);
        await assert.rejects(stat(destination), { code: "ENOENT" });
    } finally {
        // Permit the broken implementation to drain after the assertion so this regression cannot hang the runner.
        releaseCancellation();
        await task.catch(() => {});
    }
});

test("download size rejection drains the file before the transfer deadline despite unacknowledged cancellation", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-remote-oversized-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const destination = join(directory, "partial.stash");
    let releaseCancellation: () => void = () => {};
    const cancellation = new Promise<void>((resolve) => {
        releaseCancellation = resolve;
    });
    const task = downloadArchive(
        async () =>
            new Response(
                new ReadableStream({
                    start(c) {
                        c.enqueue(new Uint8Array(32));
                    },
                    cancel() {
                        return cancellation;
                    },
                }),
                {
                    headers: {
                        "content-type": "application/octet-stream",
                        "content-length": "16",
                    },
                },
            ),
        new URL(downloadUrl),
        destination,
        {
            backupId: id,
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
        new AbortController().signal,
        3000,
    );
    const result = await Promise.race([
        task.then(
            () => "unexpected success",
            (error) => error as unknown,
        ),
        sleep(300, "still pending"),
    ]);
    try {
        assert.ok(
            result instanceof Error &&
                result.message.includes("could not be read safely"),
            String(result),
        );
        await assert.rejects(stat(destination), { code: "ENOENT" });
    } finally {
        releaseCancellation();
        await task.catch(() => {});
    }
});
