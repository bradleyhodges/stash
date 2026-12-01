import assert from "node:assert/strict";
import { test } from "node:test";

import { readConfig } from "../src/config.js";
import { trustProxyFromEnv } from "../src/lib/cors.js";
import { buildServer } from "../src/server.js";

const dependencies = {
    probe: async () => {},
    migrate: async () => {},
    hasAdministrator: async () => false,
    close: async () => {},
};

test("core admin seam requires authorization and cross-site cookie writes cannot bypass with bearer header", async () => {
    const app = await buildServer({
        config: readConfig({}),
        dependencies,
        logger: false,
        admin: {
            authorize: async (request, reply) => {
                if (request.headers.authorization !== "Bearer valid")
                    return reply.code(401).send({ error: "Unauthorized" });
            },
            routes: async (server) => {
                server.post("/settings", async () => ({ ok: true }));
            },
        },
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    try {
        assert.equal(
            (
                await app.server.inject({
                    method: "POST",
                    url: "/_core/admin/settings",
                })
            ).statusCode,
            401,
        );
        assert.equal(
            (
                await app.server.inject({
                    method: "POST",
                    url: "/_core/admin/settings",
                    headers: {
                        cookie: "session=x",
                        origin: "https://evil.test",
                        authorization: "Bearer valid",
                    },
                })
            ).statusCode,
            403,
        );
        assert.equal(
            (
                await app.server.inject({
                    method: "POST",
                    url: "/_core/admin/settings",
                    headers: {
                        host: "stash.test",
                        cookie: "session=x",
                        origin: "http://stash.test",
                        authorization: "Bearer valid",
                    },
                })
            ).statusCode,
            200,
        );
        for (const [site, expected] of [
            [undefined, 403],
            ["same-origin", 200],
            ["none", 403],
        ] as const) {
            const response = await app.server.inject({
                method: "POST",
                url: "/_core/admin/settings",
                headers: {
                    cookie: "session=x",
                    authorization: "Bearer valid",
                    ...(site ? { "sec-fetch-site": site } : {}),
                },
            });
            assert.equal(response.statusCode, expected);
        }
    } finally {
        await app.server.close();
    }
});

test("configured origins are canonical and a wildcard never grants cookie access", () => {
    assert.deepEqual(
        readConfig({
            CORS_ORIGIN:
                "*, https://EXTERNAL.test:443/, http://stash.test:6350",
        }).corsOrigins,
        ["https://external.test", "http://stash.test:6350"],
    );
    for (const value of [
        "https://user@external.test",
        "https://external.test/path",
        "https://external.test/?q=x",
        "ftp://external.test",
    ])
        assert.throws(
            () => readConfig({ CORS_ORIGIN: value }),
            /Invalid CORS_ORIGIN/,
        );
});

test("forwarded host is ignored for origin authorization unless the direct peer is trusted", async () => {
    for (const trusted of [false, true]) {
        const app = await buildServer({
            config: readConfig({
                TRUST_PROXY: trusted ? "127.0.0.1/32" : "false",
            }),
            dependencies,
            logger: false,
            admin: {
                authorize: async () => {},
                routes: async (server) => {
                    server.post("/write", async () => ({}));
                },
            },
        });
        app.lifecycle.start();
        await app.lifecycle.waitForAttempt();
        try {
            const response = await app.server.inject({
                method: "POST",
                url: "/_core/admin/write",
                remoteAddress: "127.0.0.1",
                headers: {
                    host: "internal:6350",
                    "x-forwarded-host": "external.test",
                    origin: "https://external.test",
                    cookie: "session=secret",
                },
            });
            assert.equal(response.statusCode, trusted ? 200 : 403);
        } finally {
            await app.server.close();
        }
    }
});

test("CIDR proxy trust rejects malformed prefixes and matches IPv4 mapped peers narrowly", () => {
    for (const value of [
        "127.0.0.1/",
        "127.0.0.1/-0",
        "127.0.0.1/33",
        "::1/129",
        "example.com",
    ])
        assert.throws(() => trustProxyFromEnv(value));
    const trust = trustProxyFromEnv("127.0.0.1/32");
    assert.ok(trust);
    assert.equal(trust("::ffff:127.0.0.1", 0), true);
    assert.equal(trust("192.168.1.1", 0), false);
});

test("public request errors and access logs never expose URLs, credentials or exception messages", async () => {
    const lines: string[] = [];
    const app = await buildServer({
        config: readConfig({}),
        dependencies,
        logger: {
            level: "info",
            stream: {
                write: (line: string) => {
                    lines.push(line);
                },
            },
        },
        admin: {
            authorize: async () => {},
            routes: async (server) => {
                server.get("/fail", async () => {
                    throw new Error(
                        "postgres://user:secret@internal SELECT private",
                    );
                });
            },
        },
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    try {
        const response = await app.server.inject({
            url: "/_core/admin/fail?token=query-secret",
            headers: {
                authorization: "Bearer auth-secret",
                cookie: "secret-cookie",
                "x-api-key": "api-secret",
            },
        });
        assert.equal(response.statusCode, 500);
        assert.doesNotMatch(
            response.body + lines.join(""),
            /postgres|query-secret|auth-secret|secret-cookie|api-secret|SELECT|internal/,
        );
    } finally {
        await app.server.close();
    }
});
