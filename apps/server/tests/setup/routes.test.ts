import assert from "node:assert/strict";
import { test } from "node:test";

import Fastify from "fastify";

import { setupRoutes } from "../../src/setup/routes.js";
import { setupInput } from "./fixtures.js";

async function fixture() {
    let configured = false,
        writes = 0,
        now = Date.now();
    const server = Fastify();
    await server.register(
        setupRoutes({
            secret: () => "setup-integration-secret-at-least-32-characters",
            origin: "https://stash.example.test",
            clock: () => now,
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
                              redbarkManaged: false,
                              redbarkConfigured: false,
                          },
                validateRedbark: async () => {
                    writes++;

                    return { valid: true };
                },
                provision: async () => {
                    writes++;
                    configured = true;

                    return { created: true, pro: "not_requested" };
                },
            },
        }),
        { prefix: "/_core/setup" },
    );
    const status = await server.inject({
        url: "/_core/setup/status",
        headers: { host: "stash.example.test" },
    });
    const cookie = status.headers["set-cookie"] as string;
    const headers = {
        host: "stash.example.test",
        origin: "https://stash.example.test",
        cookie: cookie.split(";")[0],
        "x-stash-setup-token": status.json().csrfToken,
    };

    return {
        server,
        status,
        headers,
        writes: () => writes,
        expire: () => {
            now += 31 * 60_000;
        },
    };
}

test("anonymous setup requires same-origin signed cookie and never reopens after provision", async () => {
    const f = await fixture();
    try {
        assert.equal(f.status.headers["cache-control"], "private, no-store");
        assert.match(
            f.status.json().csrfToken,
            /^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{128}$/,
        );
        assert.match(
            String(f.status.headers["set-cookie"]),
            /HttpOnly; SameSite=Strict.*Secure/,
        );
        for (const headers of [
            { ...f.headers, origin: "https://other.example.test" },
            { ...f.headers, "x-stash-setup-token": "bad" },
            { ...f.headers, cookie: "" },
            {
                ...f.headers,
                cookie: `${f.headers.cookie}; ${f.headers.cookie}`,
            },
        ]) {
            const response = await f.server.inject({
                method: "POST",
                url: "/_core/setup/provision",
                headers,
                payload: setupInput,
            });
            assert.equal(response.statusCode, 403);
            assert.equal(response.json().code, "csrf_invalid");
        }
        assert.equal(f.writes(), 0);
        const response = await f.server.inject({
            method: "POST",
            url: "/_core/setup/provision",
            headers: f.headers,
            payload: setupInput,
        });
        assert.equal(response.statusCode, 201);
        assert.equal(response.json().created, true);
        const retry = await f.server.inject({
            method: "POST",
            url: "/_core/setup/provision",
            headers: f.headers,
            payload: setupInput,
        });
        assert.equal(retry.statusCode, 409);
        assert.equal(f.writes(), 1);
        const closed = await f.server.inject({
            url: "/_core/setup/status",
            headers: { host: "stash.example.test" },
        });
        assert.deepEqual(closed.json(), { configured: true });
        assert.equal(closed.headers["set-cookie"], undefined);
    } finally {
        await f.server.close();
    }
});

test("setup requests bound size, credential checks, token age and cross-site status", async () => {
    const f = await fixture();
    try {
        const crossSite = await f.server.inject({
            url: "/_core/setup/status",
            headers: { "sec-fetch-site": "cross-site" },
        });
        assert.equal(crossSite.statusCode, 403);
        const huge = await f.server.inject({
            method: "POST",
            url: "/_core/setup/redbark",
            headers: f.headers,
            payload: { apiKey: "s".repeat(20_000) },
        });
        assert.equal(huge.statusCode, 413);
        assert.equal(f.writes(), 0);
        for (let attempt = 0; attempt < 9; attempt++) {
            const response = await f.server.inject({
                method: "POST",
                url: "/_core/setup/redbark",
                headers: f.headers,
                payload: { apiKey: "test" },
            });
            assert.equal(response.statusCode, 200);
        }
        const limited = await f.server.inject({
            method: "POST",
            url: "/_core/setup/redbark",
            headers: f.headers,
            payload: { apiKey: "test" },
        });
        assert.equal(limited.statusCode, 429);
        assert.equal(limited.headers["retry-after"], "60");
        f.expire();
        const expired = await f.server.inject({
            method: "POST",
            url: "/_core/setup/provision",
            headers: f.headers,
            payload: setupInput,
        });
        assert.equal(expired.statusCode, 403);
    } finally {
        await f.server.close();
    }
});
