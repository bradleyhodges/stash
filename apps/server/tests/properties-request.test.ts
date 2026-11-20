import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { PropertyAutomationAuthorizationError } from "@repo/database/wealth/property-automation";
import Fastify from "fastify";

import { ProError } from "../src/services/pro/errors.js";
import type { ProStatus } from "../src/services/pro/service.js";
import { propertyRoutes } from "../src/services/properties/routes.js";

const command = {
    requestId: "00000000-0000-4000-8000-000000000001",
    action: "asset.create",
    asset: {
        kind: "property",
        name: "Transport regression home",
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

const activePro: ProStatus = {
    state: "active",
    instanceId: "test",
    features: ["market_data", "remote_backups", "uptime_monitoring"],
    subscriptionStatus: "trialing",
    lastConfirmedAt: null,
    lastCheckedAt: null,
    retryAt: null,
    issue: null,
};

test("a completed HTTP POST body does not cancel fresh Pro verification before the save", async (t) => {
    const app = Fastify();
    let checks = 0;
    let saved = 0;
    await app.register(
        propertyRoutes(
            {
                propertySearch: async () => ({
                    apiVersion: "1",
                    suggestions: [],
                }),
                refreshEntitlement: async (signal) => {
                    checks++;
                    // Real I/O yields after IncomingMessage emits close for the consumed POST body.
                    await delay(20);
                    if (signal?.aborted) throw new ProError("cancelled");
                    return activePro;
                },
            },
            {
                actor: () => "test-user",
                write: async (_user, _command, authorization) => {
                    await delay(5);
                    if (!authorization?.allowPropertyAutomation)
                        throw new PropertyAutomationAuthorizationError();
                    saved++;
                    return { success: true, id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" };
                },
            },
        ),
    );
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    t.after(() => app.close());
    const response = await fetch(`${origin}/properties/command`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(command),
    });
    assert.equal(response.status, 200, await response.text());
    assert.equal(checks, 1);
    assert.equal(saved, 1);
});

test("disconnecting during Pro verification cancels the lookup and prevents an authorized save", {
    timeout: 5000,
}, async (t) => {
    const app = Fastify();
    let startedResolve = () => {};
    const started = new Promise<void>((resolve) => {
        startedResolve = resolve;
    });
    let cancelledResolve = () => {};
    const cancelled = new Promise<void>((resolve) => {
        cancelledResolve = resolve;
    });
    let saved = 0;
    await app.register(
        propertyRoutes(
            {
                propertySearch: async () => ({
                    apiVersion: "1",
                    suggestions: [],
                }),
                refreshEntitlement: async (signal) => {
                    startedResolve();
                    assert.ok(signal);
                    assert.equal(signal.aborted, false);
                    await new Promise<void>((resolve) =>
                        signal.addEventListener("abort", () => resolve(), {
                            once: true,
                        }),
                    );
                    cancelledResolve();
                    // An adapter may finish despite cancellation; the route must still withhold the writer capability.
                    return activePro;
                },
            },
            {
                actor: () => "test-user",
                write: async (_user, _command, authorization) => {
                    if (!authorization?.allowPropertyAutomation)
                        throw new PropertyAutomationAuthorizationError();
                    saved++;
                    return { success: true, id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" };
                },
            },
        ),
    );
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    const controller = new AbortController();
    t.after(async () => {
        controller.abort();
        await app.close();
    });
    const response = fetch(`${origin}/properties/command`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(command),
        signal: controller.signal,
    });
    const rejected = assert.rejects(response, { name: "AbortError" });
    await started;
    controller.abort();
    await rejected;
    await cancelled;
    await delay(10);
    assert.equal(saved, 0);
});
