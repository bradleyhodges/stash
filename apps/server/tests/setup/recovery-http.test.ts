import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { request } from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import {
    type RecoveryStatus,
    recoveryPollSchema,
    recoveryStatusSchema,
} from "@repo/setup/recovery";
import {
    recoveryStartRecipient,
    sealRecoveryStart,
} from "@repo/shared/recovery-key-transport.ts";

import { readConfig } from "../../src/config.js";
import { buildServer } from "../../src/server.js";
import {
    type RecoveryService,
    RecoveryServiceError,
} from "../../src/services/recovery/service-contract.js";
import { setupRoutes } from "../../src/setup/routes.js";
import { sealedSetupBody } from "./fixtures.js";

/** Exercise actual Node sockets, core maintenance gates and injected orchestration. */
const fixture = async (
    options: {
        bodyMs?: number;
        uploadMs?: number;
        publicOrigin?: string;
        overrides?: Partial<RecoveryService>;
    } = {},
) => {
    const operations = new Map<string, RecoveryStatus>();
    let configured = false,
        now = Date.now(),
        begins = 0,
        chunks = 0,
        cancelled = false;
    const service: RecoveryService = {
        available: () => true,
        begin: async (input, token) => {
            begins++;
            const status: RecoveryStatus = {
                id: randomUUID(),
                source: input.source,
                phase:
                    input.source === "upload"
                        ? "awaiting_upload"
                        : "downloading",
                ...(input.source === "upload"
                    ? { totalBytes: input.archiveSize }
                    : {}),
            };
            operations.set(token, status);
            return status;
        },
        status: async (token) => operations.get(token) ?? null,
        upload: async (token, stream, signal) => {
            const status = operations.get(token);
            if (!status) throw new RecoveryServiceError("access_denied");
            signal.addEventListener(
                "abort",
                () => {
                    cancelled = true;
                },
                { once: true },
            );
            for await (const _chunk of stream) {
                chunks++;
                signal.throwIfAborted();
            }
            status.phase = "validating";
            return status;
        },
        cancel: async (token) => {
            const status = operations.get(token);
            if (!status) throw new RecoveryServiceError("access_denied");
            if (status.phase !== "completed") status.phase = "cancelled";
            return status;
        },
        ...options.overrides,
    };
    const app = await buildServer({
        config: {
            ...readConfig({ CORS_ORIGIN: options.publicOrigin }),
            proxyIdleTimeoutMs: options.bodyMs ?? 1000,
        },
        logger: false,
        dependencies: {
            probe: async () => {},
            migrate: async () => {},
            hasAdministrator: async () => configured,
            quiesceWeb: async () => {},
            close: async () => {},
        },
        webControl: {
            supported: true,
            pause: async () => {},
            resume: async () => {},
            close: () => {},
        },
        setup: setupRoutes({
            origin: options.publicOrigin,
            secret: () => "recovery-tests-auth-secret-at-least-32-characters",
            clock: () => now,
            uploadTimeoutMs: options.uploadMs ?? 1000,
            service: {
                available: async () => !configured,
                status: async () =>
                    configured
                        ? { configured: true }
                        : {
                              configured: false,
                              defaults: {
                                  currency: "AUD",
                                  timezone: "Australia/Perth",
                                  holidaysCountry: "AU",
                                  holidaysState: "WA",
                              },
                              redbarkConfigured: false,
                              redbarkManaged: false,
                          },
                validateRedbark: async () => {
                    await delay(120);
                    return { valid: true };
                },
                provision: async () => ({
                    created: true,
                    pro: "not_requested",
                }),
            },
            recovery: service,
        }),
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    const origin = await app.server.listen({ host: "127.0.0.1", port: 0 });
    const response = await fetch(`${origin}/_core/setup/status`);
    const status = (await response.json()) as {
        csrfToken: string;
        recoveryAvailable: boolean;
    };
    assert.equal(status.recoveryAvailable, true);
    const cookies = response.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    const headers = {
        origin: options.publicOrigin ?? origin,
        cookie: cookies.map((cookie) => cookie.split(";")[0]).join("; "),
        "x-stash-setup-token": status.csrfToken,
    };
    const getRecipient = (changed = {}) =>
        fetch(`${origin}/_core/setup/recovery/recipient`, {
            method: "POST",
            headers: { ...headers, ...changed },
        });
    const submit = (body: unknown, changed = {}) =>
        fetch(`${origin}/_core/setup/recovery/begin`, {
            method: "POST",
            headers: {
                ...headers,
                ...changed,
                "content-type": "application/json",
            },
            body: JSON.stringify(body),
        });
    const begin = async (size = 4, changed = {}) => {
        const response = await getRecipient();
        if (!response.ok) return response;

        const recipient = recoveryStartRecipient.parse(await response.json());
        return submit(
            await sealRecoveryStart(recipient, {
                source: "upload",
                encryptionKey: "",
                archiveSize: size,
                ...changed,
            }),
        );
    };
    return {
        ...app,
        origin,
        headers,
        begin,
        getRecipient,
        submit,
        operations,
        counts: () => ({ begins, chunks, cancelled }),
        configure: () => {
            configured = true;
        },
        expire: (milliseconds = 31 * 60_000) => {
            now += milliseconds;
        },
    };
};

/** Hold the socket open between real body chunks to expose premature buffering/timeouts. */
const upload = (
    url: string,
    headers: Record<string, string>,
    pieces: string[],
    pause = 0,
    method = "PUT",
) =>
    new Promise<number>((resolve, reject) => {
        const client = request(url, { method, headers }, (response) => {
            response.resume();
            response.once("end", () => resolve(response.statusCode ?? 0));
        });
        client.on("error", reject);
        void (async () => {
            for (const piece of pieces) {
                if (client.destroyed) return;
                client.write(piece);
                if (pause) await delay(pause);
            }
            client.end();
        })().catch(reject);
    });

test("admission requires signed setup CSRF, origin, operation cookie and empty-instance state", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());
    for (const changed of [
        { origin: "https://evil.example" },
        { "x-stash-setup-token": "bad" },
        { cookie: "" },
    ]) {
        const response = await fetch(`${f.origin}/_core/setup/recovery/begin`, {
            method: "POST",
            headers: {
                ...f.headers,
                ...changed,
                "content-type": "application/json",
            },
            body: JSON.stringify({
                source: "upload",
                encryptionKey: "",
                archiveSize: 4,
            }),
        });
        assert.equal(response.status, 403);
    }
    assert.equal(f.counts().begins, 0);
    assert.equal((await f.begin()).status, 202);
    f.configure();
    assert.equal((await f.begin()).status, 409);
    assert.equal(f.counts().begins, 1);
});

test("a plaintext restore request never reaches recovery admission", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());

    const response = await fetch(`${f.origin}/_core/setup/recovery/begin`, {
        method: "POST",
        headers: { ...f.headers, "content-type": "application/json" },
        body: JSON.stringify({
            source: "upload",
            encryptionKey: "a".repeat(64),
            archiveSize: 4,
        }),
    });
    assert.equal(response.status, 400);
    assert.equal(f.counts().begins, 0);
});

test("restore recipients are bound to the recovery cookie and consumed once", async (t) => {
    let admitted: unknown;
    const f = await fixture({
        overrides: {
            begin: async (input) => {
                admitted = input;
                return {
                    id: randomUUID(),
                    source: "pro",
                    phase: "downloading",
                };
            },
        },
    });
    t.after(() => f.server.close());

    assert.equal(
        (await f.getRecipient({ "x-stash-setup-token": "bad" })).status,
        403,
    );
    const response = await f.getRecipient();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const recipient = recoveryStartRecipient.parse(await response.json());
    const input = {
        source: "pro",
        encryptionKey: "ab".repeat(32),
        productKey: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
    };
    const envelope = await sealRecoveryStart(recipient, input);
    assert.equal(JSON.stringify(envelope).includes(input.encryptionKey), false);
    assert.equal(JSON.stringify(envelope).includes(input.productKey), false);

    const wrongCookie = f.headers.cookie.replace(
        /stashRecovery=[a-f0-9]{64}/,
        `stashRecovery=${"0".repeat(64)}`,
    );
    assert.notEqual(wrongCookie, f.headers.cookie);
    assert.equal(
        (await f.submit(envelope, { cookie: wrongCookie })).status,
        409,
    );
    assert.equal(admitted, undefined);
    assert.equal((await f.submit(envelope)).status, 202);
    assert.deepEqual(admitted, input);
    admitted = undefined;
    const retry = await f.submit(envelope);
    assert.equal(retry.status, 409);
    assert.deepEqual(await retry.json(), {
        code: "recovery_recipient_expired",
        error: "Recovery could not complete.",
    });
    assert.equal(admitted, undefined);
});

test("expired or tampered restore submissions cannot reach admission", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());
    const input = { source: "upload", encryptionKey: "", archiveSize: 4 };

    const first = recoveryStartRecipient.parse(
        await (await f.getRecipient()).json(),
    );
    const expired = await sealRecoveryStart(first, input);
    f.expire(60_001);
    assert.equal((await f.submit(expired)).status, 409);

    const second = recoveryStartRecipient.parse(
        await (await f.getRecipient()).json(),
    );
    const envelope = await sealRecoveryStart(second, input);
    const tampered = {
        ...envelope,
        ciphertext:
            (envelope.ciphertext.startsWith("A") ? "B" : "A") +
            envelope.ciphertext.slice(1),
    };
    assert.equal((await f.submit(tampered)).status, 400);
    assert.equal((await f.submit(envelope)).status, 409);
    assert.equal(f.counts().begins, 0);
    assert.equal((await f.begin()).status, 202);
});

test("remote HTTP cannot submit a recovery key or archive", async (t) => {
    const f = await fixture({ publicOrigin: "http://stash.example.test" });
    t.after(() => f.server.close());

    const denied = await f.begin(4, { encryptionKey: "a".repeat(64) });
    assert.equal(denied.status, 400);
    assert.deepEqual(await denied.json(), {
        code: "insecure_recovery_transport",
        error: "Recovery could not complete.",
    });
    assert.equal(f.counts().begins, 0);

    const token = f.headers.cookie.match(
        /\bstashRecovery=([a-f0-9]{64})\b/,
    )?.[1];
    assert.ok(token);
    f.operations.set(token, {
        id: randomUUID(),
        source: "upload",
        phase: "awaiting_upload",
        totalBytes: 4,
    });
    const status = await fetch(`${f.origin}/_core/setup/recovery/status`, {
        headers: f.headers,
    });
    assert.equal(status.status, 200);
    assert.equal(
        recoveryPollSchema.parse(await status.json()).operation?.phase,
        "awaiting_upload",
    );

    const rejectedUpload = await upload(
        `${f.origin}/_core/setup/recovery/upload`,
        {
            ...f.headers,
            "content-type": "application/octet-stream",
            "content-length": "4",
        },
        ["test"],
    );
    assert.equal(rejectedUpload, 400);
    assert.equal(f.counts().chunks, 0);
});

test("accepts the configured public HTTPS origin behind a reverse proxy", async (t) => {
    const f = await fixture({ publicOrigin: "https://stash.example.test" });
    t.after(() => f.server.close());

    const admitted = await f.begin(4, { encryptionKey: "a".repeat(64) });
    assert.equal(admitted.status, 202);
    assert.equal(f.counts().begins, 1);
});

test("native upload streams before completion, checks exact byte size and cancels on disconnect", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());
    assert.equal((await f.begin()).status, 202);
    const pending = upload(
        `${f.origin}/_core/setup/recovery/upload`,
        { ...f.headers, "content-type": "application/octet-stream" },
        ["ab", "cd"],
        60,
    );
    await delay(40);
    assert.equal(
        f.counts().chunks,
        1,
        "Service receives the first chunk before the final body chunk",
    );
    assert.equal(await pending, 202);

    assert.equal((await f.begin()).status, 202);
    assert.equal(
        await upload(
            `${f.origin}/_core/setup/recovery/upload`,
            { ...f.headers, "content-type": "application/octet-stream" },
            ["abc"],
        ),
        400,
    );
    assert.equal((await f.begin()).status, 202);
    assert.equal(
        await upload(
            `${f.origin}/_core/setup/recovery/upload`,
            { ...f.headers, "content-type": "application/octet-stream" },
            ["abcde"],
        ),
        413,
    );
    assert.equal((await f.begin()).status, 202);
    const client = request(`${f.origin}/_core/setup/recovery/upload`, {
        method: "PUT",
        headers: { ...f.headers, "content-type": "application/octet-stream" },
    });
    client.on("error", () => {});
    client.write("a");
    await delay(20);
    client.destroy();
    await delay(20);
    assert.equal(f.counts().cancelled, true);
});

test("only an authenticated admitted upload receives the extended body deadline", async (t) => {
    const f = await fixture({ bodyMs: 50, uploadMs: 1000 });
    t.after(() => f.server.close());
    assert.equal((await f.begin()).status, 202);
    assert.equal(
        await upload(
            `${f.origin}/_core/setup/recovery/upload`,
            { ...f.headers, "content-type": "application/octet-stream" },
            ["a", "b", "c", "d"],
            30,
        ),
        202,
    );
    const before = f.counts().chunks;
    assert.equal(
        await upload(
            `${f.origin}/_core/setup/recovery/upload`,
            { origin: f.origin, "content-type": "application/octet-stream" },
            ["a", "b"],
            30,
        ),
        403,
    );
    assert.equal(f.counts().chunks, before);
    const late = await sealedSetupBody(f.origin, f.headers, "redbark", {
        apiKey: "test",
    });
    assert.equal(
        await upload(
            `${f.origin}/_core/setup/redbark`,
            { ...f.headers, "content-type": "application/json" },
            [late.slice(0, 20), late.slice(20)],
            80,
            "POST",
        ),
        408,
    );
    const prompt = await sealedSetupBody(f.origin, f.headers, "redbark", {
        apiKey: "test",
    });
    assert.equal(
        await upload(
            `${f.origin}/_core/setup/redbark`,
            { ...f.headers, "content-type": "application/json" },
            [prompt.slice(0, 20), prompt.slice(20)],
            10,
            "POST",
        ),
        200,
        "The body deadline ends when receipt completes, before slower handler work settles",
    );
    // An expired body timer must not affect the next ordinary request on a fresh socket.
    assert.equal((await fetch(`${f.origin}/_core/setup/status`)).status, 200);
});

test("poll and cancel survive setup token expiry, maintenance and restored accounts without opening other writes", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());
    await f.begin();
    f.expire();
    const refreshed = await fetch(`${f.origin}/_core/setup/status`, {
        headers: { cookie: f.headers.cookie },
    });
    const cap = f.headers.cookie
        .split("; ")
        .find((part) => part.startsWith("stashRecovery="));
    assert.ok(
        refreshed.headers
            .getSetCookie()
            .some((cookie) => cookie.startsWith(`${cap};`)),
    );
    f.configure();
    let release = () => {};
    let entered = () => {};
    const started = new Promise<void>((resolve) => {
        entered = resolve;
    });
    const hold = new Promise<void>((resolve) => {
        release = resolve;
    });
    const snapshot = f.maintenance.snapshot(async () => {
        entered();
        await hold;
    }, new AbortController().signal);
    await started;
    try {
        const poll = await fetch(`${f.origin}/_core/setup/recovery/status`, {
            headers: { cookie: f.headers.cookie },
        });
        assert.equal(poll.status, 200);
        assert.match(poll.headers.get("set-cookie") ?? "", /Max-Age=7200/);
        const cancel = await fetch(`${f.origin}/_core/setup/recovery/cancel`, {
            method: "POST",
            headers: { origin: f.origin, cookie: f.headers.cookie },
        });
        assert.equal(cancel.status, 200);
        assert.equal(
            recoveryStatusSchema.parse(await cancel.json()).phase,
            "cancelled",
        );
        assert.equal((await f.begin()).status, 503);
        assert.equal(
            (
                await fetch(`${f.origin}/_core/setup/recovery/cancel`, {
                    method: "POST",
                    headers: {
                        origin: "https://evil.example",
                        cookie: f.headers.cookie,
                    },
                })
            ).status,
            403,
        );
        assert.equal(
            (
                await fetch(`${f.origin}/_core/setup/recovery/cancel`, {
                    method: "POST",
                    headers: { origin: f.origin },
                })
            ).status,
            403,
        );
    } finally {
        release();
        await snapshot;
    }
});

test("invalid inputs and service failures never expose submitted keys or raw diagnostics", async (t) => {
    const f = await fixture({
        overrides: {
            begin: async () => {
                throw new Error("private-key-and-database-diagnostic");
            },
        },
    });
    t.after(() => f.server.close());
    const response = await f.begin(4, { encryptionKey: "ab".repeat(32) });
    assert.equal(response.status, 503);
    const text = await response.text();
    assert.doesNotMatch(text, /private-key|database-diagnostic|abababab/);
    assert.equal((await f.begin(0)).status, 400);
    assert.equal((await f.begin(16 * 1024 ** 3 + 1)).status, 400);
});
