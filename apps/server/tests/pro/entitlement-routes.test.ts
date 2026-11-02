import assert from "node:assert/strict";
import { test } from "node:test";

import { JobAccessError } from "@repo/database/jobs/types";
import Fastify from "fastify";
import { encode } from "next-auth/jwt";

import { createSessionBoundary } from "../../src/lib/admin.js";
import { entitlementRoutes } from "../../src/services/pro/entitlement-routes.js";
import type { ProStatus } from "../../src/services/pro/service.js";

test("entitlements require a current user and expose only confirmed membership and features", async (t) => {
    const secret = "entitlement-test-secret-with-at-least-32-characters";
    let exists = true;
    let reads = 0;
    let fail = false;
    const status: ProStatus = {
        state: "issue",
        instanceId: "private-instance-identifier",
        features: ["market_data", "remote_backups", "uptime_monitoring"],
        subscriptionStatus: "active",
        lastConfirmedAt: "2026-10-28T10:00:00Z",
        lastCheckedAt: "2026-10-28T11:00:00Z",
        retryAt: null,
        issue: {
            code: "license_revoked",
            retryable: false,
            since: "2026-10-28T11:00:00Z",
        },
    };
    const boundary = createSessionBoundary({
        secret: () => secret,
        configuredOrigin: async () => "https://stash.test",
        readRestoreEpoch: async () => null,
        checkUser: async (actor) => {
            if (actor !== "member" || !exists)
                throw new JobAccessError("Sign in to continue", 401);
        },
    });
    const app = Fastify();
    app.addHook("onRequest", boundary.authorize);
    await app.register(
        entitlementRoutes({
            getStatus: async () => {
                reads++;
                if (fail) throw new Error("private-state-credential");
                return status;
            },
        }),
        { prefix: "/_core" },
    );
    t.after(() => app.close());
    const token = await encode({ secret, token: { sub: "member" } });
    const headers = { cookie: `__Secure-next-auth.session-token=${token}` };
    const url = "/_core/pro/entitlements";
    assert.equal((await app.inject(url)).statusCode, 401);
    assert.equal(
        (await app.inject({ url, headers: { cookie: `${headers.cookie}x` } }))
            .statusCode,
        401,
    );
    assert.equal(reads, 0);

    const accepted = await app.inject({ url, headers });
    assert.equal(accepted.statusCode, 200);
    assert.deepEqual(accepted.json(), {
        confirmed: true,
        features: ["market_data", "remote_backups", "uptime_monitoring"],
    });
    assert.equal(accepted.headers["cache-control"], "private, no-store");
    assert.equal(accepted.headers.vary, "Cookie");
    assert.doesNotMatch(
        accepted.body,
        /private|license|issue|checked|subscription/i,
    );

    status.instanceId = null;
    status.features = [];
    status.state = "pending";
    assert.deepEqual((await app.inject({ url, headers })).json(), {
        confirmed: false,
        features: [],
    });
    fail = true;
    const unavailable = await app.inject({ url, headers });
    assert.equal(unavailable.statusCode, 503);
    assert.doesNotMatch(unavailable.body, /private-state-credential/);
    exists = false;
    const before = reads;
    assert.equal((await app.inject({ url, headers })).statusCode, 401);
    assert.equal(reads, before);
});
