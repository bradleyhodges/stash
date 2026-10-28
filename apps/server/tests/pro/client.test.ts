import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

import { createProClient } from "../../src/services/pro/client.js";
import { ProError } from "../../src/services/pro/errors.js";

const auth = {
    credential: "a".repeat(64),
    fingerprint: "b".repeat(64),
    fingerprintVersion: 1 as const,
};
const quote = {
    apiVersion: "1",
    kind: "metal",
    symbol: "XAU",
    currency: "USD",
    unit: "troy_ounce",
    price: "3210.00000000000001",
    asOf: "2026-10-28T00:00:00Z",
};
const json = (value: unknown) =>
    new Response(JSON.stringify(value), {
        headers: { "content-type": "application/json" },
    });

test("licensed requests use fixed HTTPS origins, secret headers, explicit units and lossless decimals", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const client = createProClient({
        fetch: async (url, init) => {
            calls.push({ url: String(url), init });

            return json(quote);
        },
    });
    const result = await client.market(auth, { kind: "metal", symbol: "XAU" });
    assert.deepEqual(result, quote);
    assert.equal(
        calls[0]?.url,
        "https://entitlements.usestash.net/v1/metals/XAU",
    );
    assert.equal(
        new Headers(calls[0]?.init?.headers).get("authorization"),
        `Bearer ${auth.credential}`,
    );
    assert.equal(calls[0]?.init?.redirect, "error");
    assert.equal(calls[0]?.init?.cache, "no-store");
    assert.ok(!calls[0]?.url.includes(auth.credential));
});

test("mismatched market output, invalid dates and oversized/secret error bodies never escape validation", async () => {
    let calls = 0;
    const client = createProClient({
        fetch: async () => {
            calls++;

            return json({ ...quote, symbol: "XAG" });
        },
    });
    await assert.rejects(
        client.market(auth, { kind: "metal", symbol: "XAU" }),
        (error: unknown) =>
            error instanceof ProError && error.code === "invalid_response",
    );
    await assert.rejects(
        client.market(auth, {
            kind: "fx",
            from: "2026-02-30",
            to: "2026-03-01",
        }),
        (error: unknown) =>
            error instanceof ProError && error.code === "invalid_request",
    );
    assert.equal(calls, 1);
    const huge = createProClient({
        fetch: async () =>
            new Response("secret".repeat(200_000), {
                headers: { "content-type": "application/json" },
            }),
    });
    await assert.rejects(
        huge.entitlement(auth),
        (error: unknown) =>
            error instanceof ProError &&
            error.code === "invalid_response" &&
            !String(error).includes("secret"),
    );
});

test("deadline and caller cancellation cover a real stalled response body", async (t) => {
    const upstream = createServer((_req, res) => {
        res.writeHead(200, { "content-type": "application/json" });
        res.write('{"apiVersion":');
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    t.after(() => {
        upstream.closeAllConnections();
        upstream.close();
    });
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const fetchFixture: typeof fetch = (_url, init) =>
        fetch(`http://127.0.0.1:${address.port}`, init);
    const client = createProClient({ fetch: fetchFixture, timeoutMs: 40 });
    await assert.rejects(
        client.entitlement(auth),
        (error: unknown) =>
            error instanceof ProError && error.code === "request_timeout",
    );
    const controller = new AbortController();
    const pending = createProClient({ fetch: fetchFixture }).entitlement(
        auth,
        controller.signal,
    );
    setTimeout(() => controller.abort(), 30);
    await assert.rejects(
        pending,
        (error: unknown) =>
            error instanceof ProError && error.code === "cancelled",
    );
});

test("an injected transport ignoring abort cannot block the request deadline", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
        release = resolve;
    });
    const client = createProClient({
        timeoutMs: 20,
        fetch: async () => {
            await gate;

            return json(quote);
        },
    });
    const request = client.entitlement(auth).then(
        () => "success",
        (error: unknown) =>
            error instanceof ProError ? error.code : "unknown",
    );
    try {
        assert.equal(
            await Promise.race([
                request,
                new Promise<string>((resolve) =>
                    setTimeout(() => resolve("stalled"), 100),
                ),
            ]),
            "request_timeout",
        );
    } finally {
        release();
        await request;
    }
});

test("heartbeat contract sends only version and health and validates receipt", async () => {
    const client = createProClient({
        fetch: async (url, init) => {
            assert.equal(url, "https://heartbeat.usestash.net/v1/heartbeat");
            assert.deepEqual(JSON.parse(String(init?.body)), {
                apiVersion: "1",
                healthy: false,
            });
            assert.equal(
                new Headers(init?.headers).get("x-stash-fingerprint"),
                auth.fingerprint,
            );

            return json({
                apiVersion: "1",
                receivedAt: "2026-10-28T00:00:00Z",
            });
        },
    });
    assert.deepEqual(await client.heartbeat(auth, false), {
        apiVersion: "1",
        receivedAt: "2026-10-28T00:00:00Z",
    });
    const invalid = createProClient({
        fetch: async () => json({ apiVersion: "1", receivedAt: "invalid" }),
    });
    await assert.rejects(invalid.heartbeat(auth, true), ProError);
});
