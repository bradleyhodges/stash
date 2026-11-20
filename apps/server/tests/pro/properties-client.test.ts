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

test("property rate limits honour equivalent Retry-After dates and seconds within the client bounds", async (t) => {
    const now = Date.UTC(2026, 10, 20, 8);
    const hourMs = 3_600_000;
    t.mock.method(Date, "now", () => now);

    for (const [header, expectedDelay] of [
        ["28800", 8 * hourMs],
        [new Date(now + 8 * hourMs).toUTCString(), 8 * hourMs],
        ["Friday, 20-Nov-26 16:00:00 GMT", 8 * hourMs],
        ["Fri Nov 20 16:00:00 2026", 8 * hourMs],
        [new Date(now + 48 * hourMs).toUTCString(), 24 * hourMs],
        [new Date(now - hourMs).toUTCString(), 60_000],
        ["not a date", 60_000],
        ["2.5", 60_000],
    ] as const) {
        const client = createProClient({
            fetch: async () =>
                Response.json(
                    {
                        apiVersion: "1",
                        requestId: "rate-limit-fixture",
                        error: {
                            code: "rate_limited",
                            message: "Retry later",
                            retryable: true,
                        },
                    },
                    { status: 429, headers: { "Retry-After": header } },
                ),
        });

        await assert.rejects(
            client.propertyValue(auth, quote.addressId),
            { code: "rate_limited", retryAfterMs: expectedDelay },
            header,
        );
    }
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

test("property diagnostics reject untrusted references and preserve actual local transport causes", async () => {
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
    const cause = Object.assign(
        new Error("getaddrinfo ENOTFOUND entitlements.usestash.net"),
        { code: "ENOTFOUND" },
    );
    const transport = createProClient({
        fetch: async () => {
            throw cause;
        },
    });
    await assert.rejects(
        transport.propertySearch(auth, "10 Main"),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.deepEqual(error.diagnostics, { stage: "transport" });
            assert.equal(error.cause, cause);
            assert.equal(JSON.stringify(error).includes("private"), false);
            return true;
        },
    );
});

const failureHeaders = {
    "X-Stash-Failure-Operation": "property_value",
    "X-Stash-Failure-Stage": "provider_navigation",
    "X-Stash-Failure-Reason": "provider_blocked",
    "X-Stash-Provider-Status": "403",
    "X-Request-ID": "11111111-1111-4111-8111-111111111111",
};

/** A remote error body remains the stable public API; richer evidence is separately allowlisted. */
const hostedFailure = (headers: Record<string, string>) =>
    Response.json(
        {
            apiVersion: "1",
            requestId: failureHeaders["X-Request-ID"],
            error: {
                code: "service_unavailable",
                message:
                    "Private address, Bearer secret, and HTML must not be retained",
                retryable: true,
            },
        },
        { status: 503, headers },
    );

test("property failures retain transport and provider evidence without remote messages", async () => {
    const client = createProClient({
        fetch: async () => hostedFailure(failureHeaders),
    });
    await assert.rejects(
        client.propertyValue(auth, quote.addressId),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.deepEqual(error.diagnostics, {
                stage: "response",
                status: 503,
                requestId: failureHeaders["X-Request-ID"],
                property: {
                    providerOperation: "property_value",
                    providerStage: "provider_navigation",
                    providerReason: "provider_blocked",
                    providerStatus: 403,
                },
            });
            assert.equal(error.cause, undefined);
            assert.doesNotMatch(JSON.stringify(error), /Private|Bearer|HTML/);
            return true;
        },
    );
});

test("property diagnostics preserve extraction failures after a successful provider page load", async () => {
    const client = createProClient({
        fetch: async () =>
            hostedFailure({
                ...failureHeaders,
                "X-Stash-Failure-Stage": "estimate_extraction",
                "X-Stash-Failure-Reason": "estimate_extraction_failed",
                "X-Stash-Provider-Status": "200",
            }),
    });
    await assert.rejects(
        client.propertyValue(auth, quote.addressId),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.deepEqual(error.diagnostics?.property, {
                providerOperation: "property_value",
                providerStage: "estimate_extraction",
                providerReason: "estimate_extraction_failed",
                providerStatus: 200,
            });
            return true;
        },
    );
});

test("property diagnostics reject unknown, mismatched, partial and oversized classifications", async () => {
    for (const headers of [
        { ...failureHeaders, "X-Stash-Failure-Operation": "property_search" },
        {
            ...failureHeaders,
            "X-Stash-Failure-Operation": "property_value,property_search",
        },
        { ...failureHeaders, "X-Stash-Failure-Stage": "" },
        {
            ...failureHeaders,
            "X-Stash-Failure-Reason": "arbitrary-private-reason",
        },
        { ...failureHeaders, "X-Stash-Failure-Reason": "x".repeat(4096) },
    ]) {
        const client = createProClient({
            fetch: async () => hostedFailure(headers),
        });
        await assert.rejects(
            client.propertyValue(auth, quote.addressId),
            (error: unknown) => {
                assert.ok(error instanceof ProError);
                assert.equal(error.diagnostics?.property, undefined);
                assert.equal(error.diagnostics?.status, 503);
                return true;
            },
        );
    }
    for (const providerStatus of [
        "0",
        "99",
        "600",
        "403.5",
        "403, 429",
        "1e2",
        "9".repeat(1000),
    ]) {
        const client = createProClient({
            fetch: async () =>
                hostedFailure({
                    ...failureHeaders,
                    "X-Stash-Provider-Status": providerStatus,
                }),
        });
        await assert.rejects(
            client.propertyValue(auth, quote.addressId),
            (error: unknown) => {
                assert.ok(error instanceof ProError);
                assert.equal(
                    error.diagnostics?.property?.providerReason,
                    "provider_blocked",
                );
                assert.equal(
                    error.diagnostics?.property?.providerStatus,
                    undefined,
                );
                return true;
            },
        );
    }
});

test("non-property and successful responses cannot inject property failure diagnostics", async () => {
    const client = createProClient({
        fetch: async () => hostedFailure(failureHeaders),
    });
    await assert.rejects(client.entitlement(auth), (error: unknown) => {
        assert.ok(error instanceof ProError);
        assert.equal(error.diagnostics?.property, undefined);
        return true;
    });
    const invalidSuccess = createProClient({
        fetch: async () => Response.json({}, { headers: failureHeaders }),
    });
    await assert.rejects(
        invalidSuccess.propertyValue(auth, quote.addressId),
        (error: unknown) => {
            assert.ok(error instanceof ProError);
            assert.equal(error.diagnostics?.property, undefined);
            return true;
        },
    );
});
