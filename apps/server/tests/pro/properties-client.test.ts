import assert from "node:assert/strict";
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
    addressId: "opaque:AU/123",
    currency: "AUD",
    lastUpdated: "2026-10-26",
    lowRangeValue: 650000,
    midRangeValue: 700000,
    highRangeValue: 750000,
    confidenceLevel: "high",
    checkedAt: "2026-11-05T00:00:00Z",
};

test("Australian source dates can be ahead of UTC in summer and winter", async () => {
    for (const [checkedAt, lastUpdated] of [
        ["2026-11-04T14:00:00Z", "2026-11-05"],
        ["2026-07-04T14:30:00Z", "2026-07-05"],
    ]) {
        const expected = { ...quote, checkedAt, lastUpdated };
        const client = createProClient({
            fetch: async () => Response.json(expected),
        });
        assert.deepEqual(
            await client.propertyValue(auth, quote.addressId),
            expected,
        );
    }
});

test("property client preserves opaque IDs and uses the fixed licensed origin", async () => {
    const client = createProClient({
        fetch: async (url, init) => {
            const parsed = new URL(String(url));
            assert.equal(parsed.origin, "https://entitlements.usestash.net");
            assert.equal(parsed.searchParams.get("addressId"), quote.addressId);
            assert.equal(init?.redirect, "error");
            assert.equal(
                new Headers(init?.headers).get("authorization"),
                `Bearer ${auth.credential}`,
            );
            return Response.json(quote);
        },
    });
    assert.deepEqual(await client.propertyValue(auth, quote.addressId), quote);
});

test("property client rejects wrong identity, partial, reversed and future estimates", async () => {
    for (const result of [
        { ...quote, addressId: "other" },
        { ...quote, lowRangeValue: 900000 },
        { ...quote, confidenceLevel: null },
        { ...quote, lastUpdated: "2099-01-01" },
    ]) {
        const client = createProClient({
            fetch: async () => Response.json(result),
        });
        await assert.rejects(client.propertyValue(auth, quote.addressId), {
            code: "invalid_response",
        });
    }
});

test("property requests have an enforced deadline even if transport ignores cancellation", async () => {
    const client = createProClient({
        timeoutMs: 20,
        fetch: async () => new Promise<Response>(() => {}),
    });
    await assert.rejects(client.propertyValue(auth, quote.addressId), {
        code: "request_timeout",
    });
});

test("property failures retain safe upstream status and request references for application logs", async () => {
    const requestId = "11111111-1111-4111-8111-111111111111";
    const client = createProClient({
        fetch: async () =>
            Response.json(
                {
                    apiVersion: "1",
                    requestId,
                    error: {
                        code: "service_unavailable",
                        message: "remote text must not be logged",
                        retryable: true,
                    },
                },
                { status: 503, headers: { "X-Request-ID": requestId } },
            ),
    });
    await assert.rejects(
        client.propertySearch(auth, "10 Main"),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.equal(error.code, "service_unavailable");
            assert.deepEqual(error.diagnostics, {
                stage: "response",
                status: 503,
                requestId,
            });
            assert.equal(JSON.stringify(error).includes("remote text"), false);
            return true;
        },
    );
});

test("property diagnostics reject untrusted references and retain no raw transport errors", async () => {
    const invalid = createProClient({
        fetch: async () =>
            new Response("private upstream body", {
                status: 502,
                headers: { "X-Request-ID": "private upstream reference" },
            }),
    });
    await assert.rejects(
        invalid.propertySearch(auth, "10 Main"),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.deepEqual(error.diagnostics, {
                stage: "validation",
                status: 502,
            });
            assert.equal(JSON.stringify(error).includes("private"), false);
            return true;
        },
    );
    const transport = createProClient({
        fetch: async () => {
            throw new Error("private upstream credential");
        },
    });
    await assert.rejects(
        transport.propertySearch(auth, "10 Main"),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.deepEqual(error.diagnostics, { stage: "transport" });
            assert.equal(JSON.stringify(error).includes("private"), false);
            return true;
        },
    );
});
