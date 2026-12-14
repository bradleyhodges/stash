import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import fsPromises, {
    mkdtemp,
    readFile,
    rename,
    rm,
    stat,
    writeFile,
} from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { merchantRequest } from "@repo/database/merchants/community-transport";
import { ProError } from "../../src/services/pro/errors.js";
import { createProService } from "../../src/services/pro/service.js";
import { proFixtureKey, readProFixtureState } from "./state-fixture.js";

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
        encryptionKey: proFixtureKey,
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
    const expectedHash = createHash("sha512")
        .update(productKey.toUpperCase())
        .digest("hex");
    let fail = true;
    const f = await fixture(t, async (_url, init) => {
        const request = JSON.parse(String(init?.body));
        sent.push(request);
        const saved = await readProFixtureState(f.dataDirectory);
        assert.equal(saved.pending?.keyHash, expectedHash);
        assert.equal(saved.pending?.credential, request.credential);
        assert.equal(saved.pending?.activationProof, request.activationProof);
        assert.equal(saved.identity.fingerprint, request.fingerprint);
        assert.notEqual(request.credential, request.activationProof);
        assert.match(request.credential, /^[a-f0-9]{64}$/);
        if (fail) throw new Error("transport-secret");

        return json(entitlement);
    });
    const hostId = "fixture-pro-host";
    const hostFile = join(f.dataDirectory, "fixture-host-id");
    await writeFile(hostFile, hostId);
    const originalOpen = fsPromises.open;
    t.mock.method(
        fsPromises,
        "open",
        (...[path, ...options]: Parameters<typeof originalOpen>) =>
            originalOpen(
                path === "/host/sys/class/dmi/id/product_uuid"
                    ? hostFile
                    : path,
                ...options,
            ),
    );
    syncBuiltinESMExports();
    t.after(() => {
        t.mock.restoreAll();
        syncBuiltinESMExports();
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
    const legacy = await readProFixtureState(f.dataDirectory);
    assert.equal(
        legacy.identity.fingerprint,
        createHash("sha512")
            .update(
                JSON.stringify([
                    "stash-pro",
                    1,
                    legacy.identity.installationId,
                    hostId,
                ]),
            )
            .digest("hex")
            .slice(0, 64),
    );
    assert.ok(legacy.pending);
    legacy.pending.keyHash = createHash("sha256")
        .update(productKey.toUpperCase())
        .digest("hex");
    const stored = join(f.dataDirectory, "pro", "state.json");
    await writeFile(stored, JSON.stringify(legacy));
    const restarted = createProService(f.options);
    const status = await restarted.activate(
        productKey.replaceAll("-", "").toUpperCase(),
    );
    assert.deepEqual(sent[0], sent[1]);
    assert.equal(status.state, "active");
    assert.equal(
        (await readProFixtureState(f.dataDirectory)).active?.keyHash,
        expectedHash,
    );
    assert.deepEqual(status.features, entitlement.entitlement.features);
    const encrypted = await readFile(stored, "utf8");
    const wrongKey = createProService({
        ...f.options,
        encryptionKey: () => "ee".repeat(32),
    });
    t.after(() => wrongKey.close());
    await assert.rejects(wrongKey.activate(productKey), {
        code: "storage_unavailable",
    });
    assert.equal(await readFile(stored, "utf8"), encrypted);
    assert.equal(sent.length, 2);
    for (const secret of [
        sent[0]?.credential,
        sent[0]?.activationProof,
        sent[0]?.fingerprint,
        productKey,
    ])
        assert.ok(
            !JSON.stringify(status).includes(String(secret)) &&
                !encrypted.includes(String(secret)),
        );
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

test("the first background heartbeat seals a saved activation before network access", async (t) => {
    let stored: string;
    const f = await fixture(t, async (input) => {
        if (String(input).endsWith("/activate")) return json(entitlement);
        const envelope = JSON.parse(await readFile(stored, "utf8"));
        assert.equal(typeof envelope, "string");
        throw new Error("Fixture network is offline");
    });
    t.after(() => f.service.close());
    stored = join(f.dataDirectory, "pro", "state.json");
    await f.service.activate(productKey);
    const legacy = await readProFixtureState(f.dataDirectory);
    await writeFile(stored, JSON.stringify(legacy));

    const restarted = createProService({
        ...f.options,
        health: async () => true,
    });
    t.after(() => restarted.close());
    await assert.rejects(restarted.heartbeat(), {
        code: "service_unavailable",
    });
    assert.equal(typeof JSON.parse(await readFile(stored, "utf8")), "string");
    const updated = await readProFixtureState(f.dataDirectory);
    assert.deepEqual(updated.identity, legacy.identity);
    assert.deepEqual(updated.active, legacy.active);
});

test("status remains available across a concurrent atomic replacement of sealed state", async (t) => {
    const f = await fixture(t, async () => json(entitlement));
    await f.service.activate(productKey);
    const state = join(f.dataDirectory, "pro", "state.json");
    const replacement = join(f.dataDirectory, "pro", "replacement.json");
    await writeFile(replacement, await readFile(state));

    const open = fsPromises.open;
    let replaced = false;
    t.mock.method(
        fsPromises,
        "open",
        async (...args: Parameters<typeof open>) => {
            if (args[0] === state && !replaced) {
                await rename(replacement, state);
                replaced = true;
            }

            return open(...args);
        },
    );
    syncBuiltinESMExports();
    try {
        const status = await f.service.getStatus();
        assert.ok(replaced);
        assert.equal(status.state, "active");
    } finally {
        t.mock.restoreAll();
        syncBuiltinESMExports();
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

test("an expired licence allows anonymous merchant contributions without forwarding Pro credentials", async (t) => {
    // Activate first so a missing local identity cannot produce a false positive
    let requestedAllowance = false;
    const { service } = await fixture(t, async (url) => {
        if (String(url).endsWith("/activate")) return json(entitlement);
        assert.equal(new URL(String(url)).pathname, "/v1/merchant-allowance");
        requestedAllowance = true;

        return remoteError("invalid_license", 403);
    });
    t.after(() => service.close());
    await service.activate(productKey);

    const signal = new AbortController().signal;
    const allowance = await service.merchantAllowance(signal);
    assert.ok(requestedAllowance);
    assert.equal(allowance, null);

    // Exercise the official contribution transport so a custom origin cannot suppress a leaked pass
    t.mock.property(process, "env", {
        ...process.env,
        MERCHANT_CONTRIBUTION_ORIGIN: "https://merchants.usestash.net",
    });
    const form = new FormData();
    form.set(
        "report",
        JSON.stringify({
            idempotencyKey: randomUUID(),
            consentVersion: 1,
            target: { id: "birch" },
            example: {
                amountMinor: "-302",
                currency: "AUD",
                description: "BIRCH DEMO",
                merchantName: "Birch Demo",
            },
        }),
    );
    const response = await merchantRequest(
        "/v1/contributions",
        form,
        async (url, init) => {
            assert.equal(
                String(url),
                "https://merchants.usestash.net/v1/contributions",
            );
            assert.equal(init?.method, "POST");
            assert.equal(init?.body, form);
            const headers = new Headers(init?.headers);
            assert.equal(headers.has("X-Stash-Merchant-Pass"), false);
            assert.equal(headers.has("authorization"), false);
            assert.equal(headers.has("x-stash-fingerprint"), false);

            return json(
                {
                    merchantId: "birch",
                    receipt: "receipt-for-test-contribution",
                },
                201,
            );
        },
        signal,
        undefined,
        allowance,
    );
    assert.equal(response.status, 201);
});

test("a transient allowance failure propagates so the contribution can be retried", async (t) => {
    const { service } = await fixture(t, async (url) =>
        String(url).endsWith("/activate")
            ? json(entitlement)
            : remoteError("service_unavailable", 503),
    );
    t.after(() => service.close());
    await service.activate(productKey);

    // A temporary outage must never silently consume the anonymous quota
    await assert.rejects(
        service.merchantAllowance(new AbortController().signal),
        {
            code: "service_unavailable",
            retryable: true,
        },
    );
});

test("a manual entitlement check records a new result and can retry a temporary outage immediately", async (t) => {
    let entitlementCalls = 0;
    let reply = json(entitlement);
    const f = await fixture(t, async (url, init) => {
        if (String(url).endsWith("/v1/entitlement")) {
            entitlementCalls++;
            assert.match(
                new Headers(init?.headers).get("authorization") ?? "",
                /^Bearer [a-f0-9]{64}$/,
            );
            assert.equal(init?.body, undefined);
        }

        return reply.clone();
    });
    await f.service.activate(productKey);
    f.advance();

    // Show the result of this attempt and retain the last confirmed features
    reply = remoteError("service_unavailable", 503);
    const failed = await f.service.refreshEntitlement(undefined, {
        manual: true,
    });
    assert.equal(failed.lastCheckedAt, "2026-10-28T01:00:00.000Z");
    assert.equal(failed.issue?.code, "service_unavailable");
    assert.deepEqual(failed.features, entitlement.entitlement.features);

    // Keep the scheduled wait while permitting a deliberate administrator retry
    reply = json(entitlement);
    await assert.rejects(f.service.refreshEntitlement(), {
        code: "retry_deferred",
    });
    const recovered = await f.service.refreshEntitlement(undefined, {
        manual: true,
    });
    assert.equal(recovered.state, "active");
    assert.equal(recovered.retryAt, null);
    assert.equal(entitlementCalls, 2);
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
        f.service.refreshEntitlement(undefined, { manual: true }),
        { code: "retry_deferred" },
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
    const saved = await readProFixtureState(f.dataDirectory);
    assert.equal(saved.pending, null);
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
                const saved = await readProFixtureState(f.dataDirectory);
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
    const saved = await readProFixtureState(f.dataDirectory);
    assert.equal(saved.pending, null);
    assert.equal(saved.active?.credential, confirmedCredential);
    await restarted.close();
});
