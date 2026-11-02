import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";

import { ProError } from "../../src/services/pro/errors.js";
import { createProService } from "../../src/services/pro/service.js";

const productKey = "abcde-fghij-klmno-pqrst-uvwxy";
const metadata = {
    isDocker: true,
    os: "linux",
    osVersion: "6.1",
    sourceVersion: "1.0",
    sourceCommit: "abc123",
    postgresVersion: "18.0",
};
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
const json = (body: unknown, status = 200, headers = {}) =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json", ...headers },
    });
const remoteError = (code: string, status: number) =>
    json(
        {
            apiVersion: "1",
            requestId: "test",
            error: {
                code,
                message: "secret-bearing upstream message",
                retryable: status >= 500,
            },
        },
        status,
    );

async function fixture(t: TestContext, fetch: typeof globalThis.fetch) {
    const dataDirectory = await mkdtemp(join(tmpdir(), "stash-pro-"));
    t.after(() => rm(dataDirectory, { recursive: true, force: true }));
    let now = Date.parse("2026-10-28T00:00:00Z");
    const options = {
        dataDirectory,
        fetch,
        metadata: async () => metadata,
        clock: () => now,
        random: () => 0,
    };

    return {
        dataDirectory,
        options,
        service: createProService(options),
        advance: () => {
            now += 3600_000;
        },
    };
}

test("activation persists distinct secrets before IO, retries a lost response after restart, and exposes no secrets", async (t) => {
    const sent: Record<string, unknown>[] = [];
    let fail = true;
    const f = await fixture(t, async (_url, init) => {
        const request = JSON.parse(String(init?.body));
        sent.push(request);
        const saved = JSON.parse(
            await readFile(join(f.dataDirectory, "pro", "state.json"), "utf8"),
        );
        assert.equal(saved.pending.credential, request.credential);
        assert.equal(saved.pending.activationProof, request.activationProof);
        assert.equal(saved.identity.fingerprint, request.fingerprint);
        assert.notEqual(request.credential, request.activationProof);
        assert.match(request.credential, /^[a-f0-9]{64}$/);
        if (fail) throw new Error("transport-secret");

        return json(entitlement);
    });
    await assert.rejects(
        f.service.activate(productKey),
        (error: unknown) =>
            error instanceof ProError &&
            error.code === "service_unavailable" &&
            !String(error).includes("transport-secret"),
    );
    f.advance();
    fail = false;
    const restarted = createProService(f.options);
    const status = await restarted.activate(
        productKey.replaceAll("-", "").toUpperCase(),
    );
    assert.deepEqual(sent[0], sent[1]);
    assert.equal(status.state, "active");
    assert.deepEqual(status.features, entitlement.entitlement.features);
    for (const secret of [
        sent[0]?.credential,
        sent[0]?.activationProof,
        sent[0]?.fingerprint,
        productKey,
    ])
        assert.ok(!JSON.stringify(status).includes(String(secret)));
    if (process.platform !== "win32") {
        assert.equal(
            (await stat(join(f.dataDirectory, "pro"))).mode & 0o777,
            0o700,
        );
        assert.equal(
            (await stat(join(f.dataDirectory, "pro", "state.json"))).mode &
                0o777,
            0o600,
        );
    }
});

test("confirmed entitlements survive outages, explicit revocation, and process recreation", async (t) => {
    let response = json(entitlement);
    const events: unknown[] = [];
    const f = await fixture(t, async () => response.clone());
    const service = createProService({
        ...f.options,
        reportIssue: async (issue) => {
            events.push(issue);
        },
    });
    await service.activate(productKey);
    response = remoteError("service_unavailable", 503);
    f.advance();
    await assert.rejects(service.refreshEntitlement(), ProError);
    let status = await createProService(f.options).getStatus();
    assert.equal(status.state, "issue");
    assert.equal(status.features.length, 3);
    assert.equal(status.issue?.code, "service_unavailable");
    response = remoteError("license_revoked", 403);
    f.advance();
    await assert.rejects(service.refreshEntitlement(), ProError);
    status = await createProService(f.options).getStatus();
    assert.equal(status.issue?.code, "license_revoked");
    assert.equal(status.features.length, 3);
    assert.equal(status.lastConfirmedAt, "2026-10-28T00:00:00Z");
    assert.equal(events.length, 2);
    assert.ok(!JSON.stringify(events).includes("secret-bearing"));
    response = json(entitlement);
    f.advance();
    assert.equal((await service.refreshEntitlement()).issue, null);
});

test("competing service instances cannot race activation and pending proof is never silently replaced", async (t) => {
    let release!: () => void;
    let started!: () => void;
    const began = new Promise<void>((resolve) => {
        started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    let calls = 0;
    const f = await fixture(t, async () => {
        calls++;
        started();
        await gate;
        throw new Error("lost");
    });
    const first = f.service.activate(productKey);
    await began;
    await assert.rejects(
        createProService(f.options).activate(productKey),
        (error: unknown) => error instanceof ProError && error.code === "busy",
    );
    release();
    await assert.rejects(first, ProError);
    f.advance();
    await assert.rejects(
        f.service.activate("zzzzz-zzzzz-zzzzz-zzzzz-zzzzz"),
        (error: unknown) =>
            error instanceof ProError && error.code === "activation_pending",
    );
    assert.equal(calls, 1);
});

test("saved state corruption fails safely without generating replacement credentials", async (t) => {
    let calls = 0;
    const f = await fixture(t, async () => {
        calls++;

        return json(entitlement);
    });
    await f.service.activate(productKey);
    await writeFile(
        join(f.dataDirectory, "pro", "state.json"),
        "{secret-corruption",
    );
    await assert.rejects(
        createProService(f.options).activate(productKey),
        (error: unknown) =>
            error instanceof ProError &&
            error.code === "storage_unavailable" &&
            !String(error).includes("secret-corruption"),
    );
    assert.equal(calls, 1);
});

test("retry-after delays and cancellation preserve pending identity", async (t) => {
    const f = await fixture(t, async () =>
        json(
            {
                apiVersion: "1",
                requestId: "test",
                error: {
                    code: "rate_limited",
                    message: "secret",
                    retryable: true,
                },
            },
            429,
            { "retry-after": "120" },
        ),
    );
    await assert.rejects(f.service.activate(productKey), ProError);
    const before = await readFile(
        join(f.dataDirectory, "pro", "state.json"),
        "utf8",
    );
    await assert.rejects(
        f.service.activate(productKey),
        (error: unknown) =>
            error instanceof ProError && error.code === "retry_deferred",
    );
    await assert.rejects(
        f.service.refreshEntitlement(AbortSignal.abort()),
        (error: unknown) =>
            error instanceof ProError && error.code === "cancelled",
    );
    assert.equal(
        await readFile(join(f.dataDirectory, "pro", "state.json"), "utf8"),
        before,
    );
});

test("shutdown cancels metadata collection and releases the durable state lock", async (t) => {
    let started!: () => void;
    const began = new Promise<void>((resolve) => {
        started = resolve;
    });
    const f = await fixture(t, async () => json(entitlement));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    const service = createProService({
        ...f.options,
        metadata: async () => {
            started();
            await gate;

            return metadata;
        },
    });
    const pending = service.activate(productKey);
    await began;
    const rejected = assert.rejects(
        pending,
        (error: unknown) =>
            error instanceof ProError && error.code === "cancelled",
    );
    const closing = service.close();
    try {
        assert.equal(
            await Promise.race([
                closing.then(() => "closed"),
                new Promise<string>((resolve) =>
                    setTimeout(() => resolve("stalled"), 100),
                ),
            ]),
            "closed",
        );
    } finally {
        release();
        await closing;
        await rejected;
    }
    assert.equal((await f.service.activate(productKey)).state, "active");
});

test("an hourly check recovers a lost activation response using the persisted pending credential", async (t) => {
    let activate = true;
    const f = await fixture(t, async (url) => {
        if (String(url).endsWith("activate") && activate)
            throw new Error("lost response");

        return json(entitlement);
    });
    await assert.rejects(f.service.activate(productKey), ProError);
    f.advance();
    activate = false;
    const restarted = createProService(f.options);
    assert.equal((await restarted.refreshEntitlement()).state, "active");
    const saved = JSON.parse(
        await readFile(join(f.dataDirectory, "pro", "state.json"), "utf8"),
    );
    assert.equal(saved.pending, null);
});

test("failed administrator issue delivery is retried without exposing upstream content", async (t) => {
    let response = json(entitlement);
    let attempts = 0;
    const f = await fixture(t, async () => response.clone());
    const service = createProService({
        ...f.options,
        reportIssue: async (issue) => {
            assert.equal(issue.code, "license_revoked");
            attempts++;
            if (attempts === 1) throw new Error("notification-secret");
        },
    });
    await service.activate(productKey);
    response = remoteError("license_revoked", 403);
    await assert.rejects(service.refreshEntitlement(), ProError);
    await assert.rejects(service.refreshEntitlement(), ProError);
    await assert.rejects(service.refreshEntitlement(), ProError);
    assert.equal(attempts, 2);
});

test("heartbeat honors durable Retry-After without changing confirmed entitlement", async (t) => {
    let calls = 0;
    const f = await fixture(t, async (url) => {
        if (String(url).includes("heartbeat.")) {
            calls++;

            return json(
                {
                    apiVersion: "1",
                    requestId: "test",
                    error: {
                        code: "rate_limited",
                        message: "secret",
                        retryable: true,
                    },
                },
                429,
                { "retry-after": "120" },
            );
        }

        return json(entitlement);
    });
    const options = { ...f.options, health: async () => false };
    const service = createProService(options);
    await service.activate(productKey);
    await assert.rejects(service.heartbeat(), ProError);
    await assert.rejects(
        createProService(options).heartbeat(),
        (error: unknown) =>
            error instanceof ProError && error.code === "retry_deferred",
    );
    assert.equal(calls, 1);
    assert.equal((await service.getStatus()).state, "active");
    f.advance();
    await assert.rejects(service.heartbeat(), ProError);
    assert.equal(calls, 2);
});

test("explicitly returning to the confirmed key clears a different pending identity before IO and after restart", async (t) => {
    let confirmedCredential = "";
    let abandonedCredential = "";
    let returning = false;
    let clearedBeforeRetry = false;
    const f = await fixture(t, async (url, init) => {
        if (String(url).endsWith("/activate")) {
            const request = JSON.parse(String(init?.body));
            if (request.productKey === "ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ-ZZZZZ") {
                abandonedCredential = request.credential;
                throw new Error("lost replacement response");
            }
            if (returning) {
                const saved = JSON.parse(
                    await readFile(
                        join(f.dataDirectory, "pro", "state.json"),
                        "utf8",
                    ),
                );
                clearedBeforeRetry = saved.pending === null;
                assert.equal(request.credential, confirmedCredential);
            } else {
                confirmedCredential = request.credential;
            }
        } else {
            const credential = new Headers(init?.headers).get("authorization");
            assert.equal(credential, `Bearer ${confirmedCredential}`);
            assert.notEqual(credential, `Bearer ${abandonedCredential}`);
        }

        return json(entitlement);
    });
    await f.service.activate(productKey);
    await assert.rejects(
        f.service.activate("zzzzz-zzzzz-zzzzz-zzzzz-zzzzz"),
        ProError,
    );
    assert.notEqual(abandonedCredential, confirmedCredential);
    f.advance();
    returning = true;
    assert.equal(
        (
            await f.service.activate(productKey, undefined, {
                replacePending: true,
            })
        ).state,
        "active",
    );
    assert.equal(clearedBeforeRetry, true);
    await f.service.close();
    const restarted = createProService(f.options);
    assert.equal((await restarted.refreshEntitlement()).state, "active");
    const saved = JSON.parse(
        await readFile(join(f.dataDirectory, "pro", "state.json"), "utf8"),
    );
    assert.equal(saved.pending, null);
    assert.equal(saved.active.credential, confirmedCredential);
    await restarted.close();
});
