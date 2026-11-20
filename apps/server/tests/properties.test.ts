import assert from "node:assert/strict";
import { test } from "node:test";

import { PropertyAutomationAuthorizationError } from "@repo/database/wealth/property-automation";
import type { PropertyValuationClaim } from "@repo/database/wealth/property-valuations";
import type { PropertyValueResponse } from "@repo/shared/wealth/property-valuations";
import Fastify from "fastify";
import { encode } from "next-auth/jwt";

import { createPropertyRunner } from "../src/jobs/properties/adapter.js";
import { createSessionBoundary } from "../src/lib/admin.js";
import { ProError } from "../src/services/pro/errors.js";
import { propertyRoutes } from "../src/services/properties/routes.js";

const command = {
    requestId: "00000000-0000-4000-8000-000000000001",
    action: "asset.create",
    asset: {
        kind: "property",
        name: "Test home",
        currency: "AUD",
        purchaseValue: 500000,
        currentValue: 600000,
        valuationDate: null,
        isPrimaryResidence: true,
        property: {
            countryCode: "AU",
            realestatePropertyId: "opaque:AU/123",
            automaticValuation: true,
        },
    },
    finance: { mode: "outright" },
};
const quote: PropertyValueResponse = {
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

test("property routes enforce session, CSRF and fresh Pro before granting the writer capability", async (t) => {
    let paid = false,
        needsAuthorization = true,
        searches = 0,
        checks = 0;
    const writes: boolean[] = [];
    const secret = "property-session-secret-at-least-32-characters";
    const boundary = createSessionBoundary({
        secret: () => secret,
        configuredOrigin: async () => "https://stash.example.com",
        readRestoreEpoch: async () => null,
        checkUser: async () => {},
    });
    const app = Fastify();
    app.addHook("onRequest", boundary.authorize);
    await app.register(
        propertyRoutes(
            {
                propertySearch: async () => {
                    searches++;
                    return { apiVersion: "1", suggestions: [] };
                },
                refreshEntitlement: async () => {
                    checks++;
                    if (!paid) throw new ProError("invalid_license");
                    return {
                        state: "active",
                        instanceId: "test",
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
            },
            {
                actor: boundary.actor,
                write: async (user, _input, options) => {
                    assert.equal(user, "member");
                    writes.push(options?.allowPropertyAutomation ?? false);
                    if (needsAuthorization && !options?.allowPropertyAutomation)
                        throw new PropertyAutomationAuthorizationError();
                    return { success: true, id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" };
                },
            },
        ),
    );
    t.after(() => app.close());
    const token = await encode({ secret, token: { sub: "member" } });
    const csrf = "a".repeat(128);
    const headers = {
        cookie: `__Secure-next-auth.session-token=${token}; csrfToken=${csrf}`,
        origin: "https://stash.example.com",
        "x-portal-csrf-token": csrf,
    };
    assert.equal(
        (await app.inject("/properties/search?query=Main")).statusCode,
        401,
    );
    assert.equal(
        (
            await app.inject({
                url: "/properties/search?query=Main&query=Other",
                headers,
            })
        ).statusCode,
        400,
    );
    assert.equal(
        (await app.inject({ url: "/properties/search?query=Main", headers }))
            .statusCode,
        200,
    );
    assert.equal(searches, 1);
    const post = (requestHeaders = headers, payload = command) =>
        app.inject({
            method: "POST",
            url: "/properties/command",
            headers: requestHeaders,
            payload,
        });
    assert.equal(
        (await post({ ...headers, "x-portal-csrf-token": "bad" })).statusCode,
        403,
    );
    assert.equal(writes.length, 0);
    assert.equal((await post()).statusCode, 403);
    assert.deepEqual(writes, [false]);
    paid = true;
    assert.equal((await post()).statusCode, 200);
    assert.deepEqual(writes, [false, false, true]);
    // Opt-out and unchanged edits succeed while the subscription/provider is unavailable.
    needsAuthorization = false;
    paid = false;
    assert.equal((await post()).statusCode, 200);
    assert.equal(checks, 2);
});

test("monthly runner bounds work, persists isolated failures and stops on subscription denial", async () => {
    let eligible = false,
        claims = 0,
        completed = 0;
    const failures: { code: string; delay: number }[] = [];
    const claim: PropertyValuationClaim = {
        id: "id",
        userId: "user",
        addressId: quote.addressId,
        currency: "AUD",
        token: "token",
        revision: 1,
        previousRateLimitMs: 0,
    };
    let providerError: string | undefined;
    const runner = createPropertyRunner(
        {
            getStatus: async () => ({
                features: eligible ? ["market_data"] : [],
            }),
            propertyValue: async () => {
                if (providerError === "denied")
                    throw new ProError("invalid_license");
                if (providerError === "missing")
                    throw new ProError("data_unavailable");
                return quote;
            },
        },
        {
            store: {
                claimPropertyValuations: async (options) => {
                    assert.equal(options.limit, 1);
                    assert.equal(options.leaseMs, 120000);
                    claims++;
                    return [claim];
                },
                completePropertyValuation: async () => {
                    completed++;
                    return "updated";
                },
                failPropertyValuation: async (_claim, code, options) => {
                    failures.push({ code, delay: options.retryAfterMs });
                    return {
                        retryAt: new Date(
                            options.now.getTime() + options.retryAfterMs,
                        ),
                        propertyRetryScheduled: true,
                    };
                },
            },
        },
    );
    const context = { signal: new AbortController().signal };
    await runner(context);
    assert.equal(claims, 0);
    eligible = true;
    assert.deepEqual(await runner(context), {
        processed: 3,
        updated: 3,
        failed: 0,
        skipped: 0,
    });
    assert.equal(completed, 3);
    providerError = "missing";
    assert.equal((await runner(context)).failed, 3);
    assert.equal(failures[0]?.delay, 7 * 86400000);
    providerError = "denied";
    assert.equal((await runner(context)).processed, 1);
    assert.equal(failures.at(-1)?.code, "invalid_license");
});

test("cancelled monthly work never commits a result after shutdown", async () => {
    const controller = new AbortController();
    const runner = createPropertyRunner(
        {
            getStatus: async () => ({ features: ["market_data"] }),
            propertyValue: async () => {
                controller.abort();
                return quote;
            },
        },
        {
            store: {
                claimPropertyValuations: async () => [
                    {
                        id: "id",
                        userId: "user",
                        addressId: quote.addressId,
                        currency: "AUD",
                        token: "token",
                        revision: 1,
                        previousRateLimitMs: 0,
                    },
                ],
                completePropertyValuation: async () => {
                    assert.fail("Must not commit after cancellation");
                },
                failPropertyValuation: async () => {
                    assert.fail("Lease must expire naturally");
                },
            },
        },
    );
    await assert.rejects(runner({ signal: controller.signal }));
});

test("monthly bookkeeping failures preserve both the original valuation error and the database cause", async () => {
    const original = new ProError("service_unavailable", 30000, {
        stage: "response",
        status: 503,
        property: {
            providerOperation: "property_value",
            providerStage: "provider_navigation",
            providerReason: "provider_blocked",
            providerStatus: 403,
        },
    });
    const database = Object.assign(
        new Error("connection terminated unexpectedly"),
        { code: "08006" },
    );
    const claim: PropertyValuationClaim = {
        id: "property-123",
        userId: "owner",
        addressId: quote.addressId,
        currency: "AUD",
        token: "lease-secret",
        revision: 1,
        previousRateLimitMs: 0,
    };
    const runner = createPropertyRunner(
        {
            getStatus: async () => ({ features: ["market_data"] }),
            propertyValue: async () => {
                throw original;
            },
        },
        {
            store: {
                claimPropertyValuations: async () => [claim],
                completePropertyValuation: async () => {
                    assert.fail("The failed estimate must not be applied");
                },
                failPropertyValuation: async (_claim, code) => {
                    assert.equal(code, "service_unavailable");
                    throw database;
                },
            },
        },
    );
    await assert.rejects(
        runner({ signal: new AbortController().signal }),
        (error: unknown) => {
            assert.ok(error instanceof AggregateError);
            assert.equal(error.cause, original);
            assert.deepEqual(error.errors, [original, database]);
            return true;
        },
    );
});

test("a cancelled property request does not write retry bookkeeping even before the caller signal changes", async () => {
    const cancellation = new ProError("cancelled");
    const runner = createPropertyRunner(
        {
            getStatus: async () => ({ features: ["market_data"] }),
            propertyValue: async () => {
                throw cancellation;
            },
        },
        {
            store: {
                claimPropertyValuations: async () => [
                    {
                        id: "property-123",
                        userId: "owner",
                        addressId: quote.addressId,
                        currency: "AUD",
                        token: "lease-secret",
                        revision: 1,
                        previousRateLimitMs: 0,
                    },
                ],
                completePropertyValuation: async () => {
                    assert.fail("Cancelled work must not be applied");
                },
                failPropertyValuation: async () => {
                    assert.fail(
                        "Cancelled work must leave the lease to expire",
                    );
                },
            },
        },
    );
    await assert.rejects(
        runner({ signal: new AbortController().signal }),
        (error: unknown) => error === cancellation,
    );
});

test("monthly local database exceptions retain their identity while persistence uses a stable failure code", async () => {
    const database = Object.assign(new Error("deadlock detected"), {
        code: "40P01",
    });
    const claim: PropertyValuationClaim = {
        id: "property-123",
        userId: "owner",
        addressId: quote.addressId,
        currency: "AUD",
        token: "lease-secret",
        revision: 1,
        previousRateLimitMs: 0,
    };
    let claimFails = true;
    let retryCode: string | undefined;
    const runner = createPropertyRunner(
        {
            getStatus: async () => ({ features: ["market_data"] }),
            propertyValue: async () => quote,
        },
        {
            store: {
                claimPropertyValuations: async () => {
                    if (claimFails) throw database;
                    return [claim];
                },
                completePropertyValuation: async () => {
                    throw database;
                },
                failPropertyValuation: async (_claim, code, options) => {
                    retryCode = code;
                    return {
                        retryAt: new Date(
                            options.now.getTime() + options.retryAfterMs,
                        ),
                        propertyRetryScheduled: true,
                    };
                },
            },
        },
    );
    const context = { signal: new AbortController().signal };
    await assert.rejects(
        runner(context),
        (error: unknown) => error === database,
    );
    claimFails = false;
    assert.deepEqual(await runner(context), {
        processed: 1,
        updated: 0,
        failed: 1,
        skipped: 0,
    });
    assert.equal(retryCode, "service_unavailable");
});

test("consecutive valuation rate limits back off with a daily cap and respect longer provider cooldowns", async () => {
    const hour = 3_600_000;
    for (const [previous, provider, expected] of [
        [0, 0, 1],
        [1, 1, 2],
        [2, 8, 8],
        [16, 1, 24],
        [24, 1, 24],
    ] as const) {
        let recordedDelay: number | undefined;
        const runner = createPropertyRunner(
            {
                getStatus: async () => ({ features: ["market_data"] }),
                propertyValue: async () => {
                    throw new ProError("rate_limited", provider * hour);
                },
            },
            {
                store: {
                    claimPropertyValuations: async () => [
                        {
                            id: "home",
                            userId: "owner",
                            addressId: quote.addressId,
                            currency: "AUD",
                            token: "lease",
                            revision: 1,
                            previousRateLimitMs: previous * hour,
                        },
                    ],
                    completePropertyValuation: async () =>
                        assert.fail("No quote was returned"),
                    failPropertyValuation: async (_claim, code, options) => {
                        assert.equal(code, "rate_limited");
                        recordedDelay = options.retryAfterMs;
                        return {
                            retryAt: new Date(
                                options.now.getTime() + options.retryAfterMs,
                            ),
                            propertyRetryScheduled: true,
                        };
                    },
                },
            },
        );

        const result = await runner({ signal: new AbortController().signal });
        assert.equal(result.processed, 1);
        assert.equal(recordedDelay, expected * hour);
    }
});
