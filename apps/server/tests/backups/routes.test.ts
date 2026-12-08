import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { test } from "node:test";
import { JobAccessError } from "@repo/database/jobs/types";
import {
    createRecoveryKeyRecipient,
    credentialRecipient,
    sealCredentials,
} from "@repo/shared/recovery-key-transport.ts";
import Fastify from "fastify";
import { encode } from "next-auth/jwt";
import { createAdministratorBoundary } from "../../src/lib/admin.js";
import {
    assertBackupCommandReady,
    createBackupJob,
} from "../../src/services/backups/jobs.js";
import { createBackupService } from "../../src/services/backups/service.js";
import { ProError } from "../../src/services/pro/errors.js";
import type { ProStatus } from "../../src/services/pro/service.js";
import { serviceRoutes } from "../../src/services/routes.js";

test("backup and Pro administration enforce current roles and CSRF, safely download secrets, and redact unexpected failures", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-service-routes-"));
    const application = join(root, "application"),
        storage = join(root, "storage");
    await mkdir(application);
    await mkdir(storage);
    const backups = createBackupService({
        directory: join(root, "backups"),
        storageDirectory: storage,
        applicationDirectory: application,
        encryptionKey: () => "ab".repeat(32),
        manifest: async () => ({
            appVersion: "1.0.0",
            sourceCommit: null,
            postgresVersion: "18",
        }),
        snapshot: (operation, signal) => operation(signal),
        dump: (output) => pipeline(Readable.from(["fixture"]), output),
        validateDump: async () => {},
    });
    let status: ProStatus = {
        state: "unconfigured",
        instanceId: null,
        features: [],
        subscriptionStatus: null,
        lastConfirmedAt: null,
        lastCheckedAt: null,
        retryAt: null,
        issue: null,
    };
    const secret = "instance-administration-test-secret-at-least-32";
    const csrf = "a".repeat(128),
        origin = "https://stash.example.test";
    let configuredOrigin = origin;
    let admin = true;
    let activationError: Error | undefined;
    let activationInput: unknown;
    let checks = 0;
    const audit: string[] = [];
    const boundary = createAdministratorBoundary({
        secret: () => secret,
        readRestoreEpoch: async () => null,
        configuredOrigin: async () => configuredOrigin,
        checkAdministrator: async (actor) => {
            if (!admin || actor !== "admin")
                throw new JobAccessError("Administrator access required", 403);
        },
    });
    const app = Fastify();
    app.addHook("onRequest", boundary.authorize);
    await app.register(
        serviceRoutes({
            backups,
            pro: {
                getStatus: async () => status,
                refreshEntitlement: async (signal?: AbortSignal) => {
                    signal?.throwIfAborted();
                    checks++;

                    return { ...status, lastCheckedAt: "2026-10-28T18:00:00Z" };
                },
                activate: async (productKey, signal, options) => {
                    signal?.throwIfAborted();
                    if (activationError) throw activationError;
                    activationInput = {
                        productKey,
                        replacePending: options?.replacePending,
                    };

                    return status;
                },
            },
            actor: boundary.actor,
            authorizeAction: async (actor, action) => {
                assert.equal(actor, "admin");
                if (!admin)
                    throw new JobAccessError(
                        "Administrator access required",
                        403,
                    );
                audit.push(action);
            },
        }),
        { prefix: "/_core/admin" },
    );
    t.after(async () => {
        await app.close();
        await backups.close();
        await rm(root, { recursive: true, force: true });
    });
    const token = await encode({ secret, token: { sub: "admin" } });
    const headers = {
        cookie: `__Secure-next-auth.session-token=${token}; csrfToken=${csrf}`,
        origin,
        "x-portal-csrf-token": csrf,
    };
    assert.equal(
        (await app.inject({ url: "/_core/admin/backups" })).statusCode,
        401,
    );
    const denied = await app.inject({
        method: "POST",
        url: "/_core/admin/backups/recovery-key",
        headers: { ...headers, origin: "https://attacker.invalid" },
        payload: {},
    });
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.json().code, "csrf_invalid");
    assert.deepEqual(audit, []);
    configuredOrigin = "http://stash.example.test";
    const insecure = await app.inject({
        method: "POST",
        url: "/_core/admin/backups/recovery-key",
        headers: {
            ...headers,
            origin: configuredOrigin,
            cookie: `next-auth.session-token=${token}; csrfToken=${csrf}`,
        },
        payload: {},
    });
    assert.equal(insecure.statusCode, 400);
    assert.equal(insecure.json().code, "insecure_recovery_transport");
    assert.deepEqual(audit, []);
    configuredOrigin = origin;
    const initial = await app.inject({ url: "/_core/admin/backups", headers });
    assert.equal(initial.json().settings.recoveryKeyId, null);
    assert.equal(initial.json().settings.recoveryKeyUnavailable, false);
    assert.equal(initial.headers["cache-control"], "private, no-store");
    const missingRecipient = await app.inject({
        method: "POST",
        url: "/_core/admin/backups/recovery-key",
        headers,
        payload: {},
    });
    assert.equal(missingRecipient.statusCode, 400);
    assert.deepEqual(audit, []);
    const recipient = await createRecoveryKeyRecipient();
    const keyResponse = await app.inject({
        method: "POST",
        url: "/_core/admin/backups/recovery-key",
        headers,
        payload: recipient.request,
    });
    assert.equal(keyResponse.statusCode, 200);
    assert.equal(keyResponse.headers["cache-control"], "private, no-store");
    const envelope = keyResponse.json();
    const key = await recipient.open(envelope);
    assert.equal(keyResponse.body.includes(key.key), false);
    const anotherRecipient = await createRecoveryKeyRecipient();
    await assert.rejects(anotherRecipient.open(envelope));
    const firstByte = envelope.ciphertext.startsWith("A") ? "B" : "A";
    await assert.rejects(
        recipient.open({
            ...envelope,
            ciphertext: firstByte + envelope.ciphertext.slice(1),
        }),
    );
    const backup = await backups.create();
    const listing = await app.inject({ url: "/_core/admin/backups", headers });
    assert.equal(listing.body.includes(key.key), false);
    assert.equal(listing.body.includes("ab".repeat(32)), false);
    assert.equal(listing.json().settings.recoveryKeyId, key.id);
    const download = await app.inject({
        url: `/_core/admin/backups/${backup.backup.id}/download`,
        headers,
    });
    assert.equal(download.statusCode, 200);
    assert.equal(download.rawPayload.length, backup.backup.size);
    assert.match(
        String(download.headers["content-disposition"]),
        /^attachment;/,
    );
    assert.equal(download.rawPayload.subarray(0, 8).toString(), "STASHBK2");
    assert.match(backup.backup.sha512 ?? "", /^[a-f0-9]{128}$/);
    assert.equal(backup.backup.sha256, undefined);

    const recoveryPath = join(root, "backups", "recovery.json");
    const savedRecovery = await readFile(recoveryPath);
    await writeFile(recoveryPath, "null");
    const unavailable = await app.inject({
        url: "/_core/admin/backups",
        headers,
    });
    assert.equal(unavailable.statusCode, 200);
    assert.equal(unavailable.json().settings.recoveryKeyId, null);
    assert.equal(unavailable.json().settings.recoveryKeyUnavailable, true);
    assert.deepEqual(unavailable.json().backups, [backup.backup]);
    const retained = await app.inject({
        url: `/_core/admin/backups/${backup.backup.id}/download`,
        headers,
    });
    assert.equal(retained.statusCode, 200);
    assert.deepEqual(retained.rawPayload, download.rawPayload);
    const keyUnavailable = await app.inject({
        method: "POST",
        url: "/_core/admin/backups/recovery-key",
        headers,
        payload: anotherRecipient.request,
    });
    assert.equal(keyUnavailable.statusCode, 503);
    assert.equal(keyUnavailable.json().code, "recovery_key_unavailable");
    await assert.rejects(backups.create(), {
        code: "recovery_key_unavailable",
    });
    assert.equal(await readFile(recoveryPath, "utf8"), "null");
    await writeFile(recoveryPath, savedRecovery);

    const conflict = await app.inject({
        method: "PATCH",
        url: "/_core/admin/backups/settings",
        headers,
        payload: { revision: 999, changes: { encryption: false } },
    });
    assert.equal(conflict.statusCode, 409);
    assert.equal(conflict.json().code, "settings_conflict");
    const remote = await app.inject({
        method: "PATCH",
        url: "/_core/admin/backups/settings",
        headers,
        payload: { revision: 1, changes: { remote: true } },
    });
    assert.equal(remote.statusCode, 409);
    assert.equal((await backups.settings()).remote, false);
    status = {
        ...status,
        state: "active",
        instanceId: "instance_1234567890",
        features: ["market_data", "remote_backups", "uptime_monitoring"],
        subscriptionStatus: "active",
    };
    const unsafe = await app.inject({
        method: "PATCH",
        url: "/_core/admin/backups/settings",
        headers,
        payload: {
            revision: 1,
            changes: { remote: true, encryption: false },
        },
    });
    assert.equal(unsafe.statusCode, 422);
    assert.equal(unsafe.json().code, "remote_encryption_required");
    assert.equal((await backups.settings()).revision, 1);

    // Status reads and unauthorized requests must never contact the licence service
    assert.equal(
        (await app.inject({ url: "/_core/admin/pro", headers })).statusCode,
        200,
    );
    const check = { method: "POST", url: "/_core/admin/pro/check" } as const;
    assert.equal(
        (
            await app.inject({
                ...check,
                headers: { cookie: headers.cookie, origin },
            })
        ).statusCode,
        403,
    );
    assert.equal(checks, 0);

    const checked = await app.inject({ ...check, headers });
    assert.equal(checked.statusCode, 200);
    assert.equal(checked.headers["cache-control"], "private, no-store");
    assert.equal(checked.json().lastCheckedAt, "2026-10-28T18:00:00Z");
    assert.equal(checks, 1);
    assert.equal(audit.at(-1), "pro_check");

    const invalid = await app.inject({
        method: "POST",
        url: "/_core/admin/pro/activate",
        headers,
        payload: { productKey: "a".repeat(25), credential: "injected" },
    });
    assert.equal(invalid.statusCode, 400);
    const plaintext = await app.inject({
        method: "POST",
        url: "/_core/admin/pro/activate",
        headers,
        payload: { productKey: "a".repeat(25) },
    });
    assert.equal(plaintext.statusCode, 400);
    assert.equal(activationInput, undefined);
    const productKey = "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY";
    const sealActivation = async (replacePending = false) => {
        const response = await app.inject({
            method: "POST",
            url: "/_core/admin/pro/activate/recipient",
            headers,
        });
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers["cache-control"], "private, no-store");
        return sealCredentials(
            "pro-activation",
            credentialRecipient.parse(response.json()),
            {
                productKey,
                replacePending,
            },
        );
    };
    const activation = await sealActivation(true);
    assert.equal(JSON.stringify(activation).includes(productKey), false);
    const newCsrf = "b".repeat(128);
    const mismatch = await app.inject({
        method: "POST",
        url: "/_core/admin/pro/activate",
        headers: {
            ...headers,
            cookie: `__Secure-next-auth.session-token=${token}; csrfToken=${newCsrf}`,
            "x-portal-csrf-token": newCsrf,
        },
        payload: activation,
    });
    assert.equal(mismatch.statusCode, 409);
    assert.equal(activationInput, undefined);
    const activate = (payload: Awaited<ReturnType<typeof sealActivation>>) =>
        app.inject({
            method: "POST",
            url: "/_core/admin/pro/activate",
            headers,
            payload,
        });
    assert.equal((await activate(activation)).statusCode, 200);
    assert.deepEqual(activationInput, { productKey, replacePending: true });
    const replay = await activate(activation);
    assert.equal(replay.statusCode, 409);
    assert.equal(replay.json().code, "credential_recipient_expired");
    activationError = new Error(
        "secret-token filesystem-path database-password",
    );
    const failed = await activate(await sealActivation());
    assert.equal(failed.statusCode, 503);
    assert.equal(failed.body.includes("secret-token"), false);
    activationError = new ProError("activation_conflict");
    const taken = await activate(await sealActivation());
    assert.equal(taken.statusCode, 409);
    admin = false;
    const auditCount = audit.length;
    assert.equal(
        (await app.inject({ url: "/_core/admin/backups", headers })).statusCode,
        403,
    );
    assert.equal(
        (
            await app.inject({
                method: "POST",
                url: "/_core/admin/backups/recovery-key",
                headers,
                payload: {},
            })
        ).statusCode,
        403,
    );
    assert.equal(audit.length, auditCount);
});

test("backup job propagates its identity to the maintenance barrier and preserves local success when remote upload fails", async () => {
    const signal = new AbortController().signal;
    const job = createBackupJob({
        create: async (actual, context) => {
            assert.equal(actual, signal);
            assert.equal(context?.runId, "backup-run");

            return {
                backup: {
                    version: 1,
                    id: "unused",
                    createdAt: "unused",
                    sequence: 1,
                    size: 1,
                    sha256: "unused",
                    encryption: "none",
                    recoveryKeyId: null,
                    appVersion: "1",
                    sourceCommit: null,
                    postgresVersion: "18",
                },
                remote: "failed",
                warnings: ["remote_failed"],
            };
        },
    });
    assert.equal(job.enabled, false);
    assert.deepEqual(await job.run({ signal, runId: "backup-run" }), {
        status: "partial",
        counts: { processed: 1, succeeded: 1, failed: 1 },
        errorCode: "provider_unavailable",
    });
});

test("generic job controls cannot enable or manually run encrypted backups without a recovery key", async () => {
    const settings = async () => ({
        encryption: true,
        recoveryKeyId: null,
        recoveryKeyUnavailable: false,
    });
    const command = {
        action: "configure" as const,
        jobId: "backups",
        enabled: true,
        version: 1,
        schedule: "0 3 * * *",
        timezone: "UTC",
    };
    await assert.rejects(assertBackupCommandReady(command, settings), {
        status: 409,
    });
    await assert.rejects(
        assertBackupCommandReady(
            {
                action: "run",
                jobId: "backups",
                requestId: "00000000-0000-4000-8000-000000000000",
            },
            settings,
        ),
        { status: 409 },
    );
    await assertBackupCommandReady({ ...command, enabled: false }, settings);
    const unreadable = async () => ({
        encryption: true,
        recoveryKeyId: null,
        recoveryKeyUnavailable: true,
    });
    await assert.rejects(assertBackupCommandReady(command, unreadable), {
        status: 409,
        message: /could not be read/,
        code: "recovery_key_unavailable",
    });
    await assertBackupCommandReady({ ...command, enabled: false }, unreadable);
    await assertBackupCommandReady(command, async () => ({
        ...(await settings()),
        recoveryKeyId: "key-id",
    }));
    await assertBackupCommandReady(command, async () => ({
        ...(await unreadable()),
        encryption: false,
    }));
});
