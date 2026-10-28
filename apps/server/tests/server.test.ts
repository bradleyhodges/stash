import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

import { readConfig } from "../src/config.js";
import { buildServer } from "../src/server.js";

const dependencies = {
    probe: async () => {},
    migrate: async () => {},
    hasAdministrator: async () => false,
    close: async () => {},
};

test("shutdown still closes instance resources after a background close failure", async () => {
    const events: string[] = [];
    const backgroundFailure = new Error("background close failed");
    const dependencyFailure = new Error("dependency close failed");
    const app = await buildServer({
        config: readConfig({}),
        logger: false,
        dependencies: {
            ...dependencies,
            close: async () => {
                events.push("dependencies");
                throw dependencyFailure;
            },
        },
        background: {
            stop() {},
            close: async () => {
                events.push("background");
                throw backgroundFailure;
            },
        },
    });
    await app.server.ready();
    await assert.rejects(app.server.close(), (error: unknown) => {
        assert.ok(error instanceof AggregateError);
        assert.deepEqual(error.errors, [backgroundFailure, dependencyFailure]);

        return true;
    });
    assert.deepEqual(events, ["background", "dependencies"]);
});
async function fixture(ready = true, overrides = {}) {
    const calls: string[] = [];
    const upstream = createServer((req, res) => {
        calls.push(req.url ?? "");
        res.statusCode = 207;
        res.setHeader("set-cookie", [
            "one=1; Path=/; HttpOnly",
            "two=2; Path=/",
        ]);
        res.setHeader("x-upstream", "preserved");
        res.setHeader(
            "x-forwarded-result",
            `${req.headers["x-forwarded-host"]}|${req.headers["x-forwarded-proto"]}|${req.headers["x-forwarded-for"]}`,
        );
        req.pipe(res);
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    const origin = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    const app = await buildServer({
        config: readConfig({ NEXT_ORIGIN: origin }),
        dependencies: { ...dependencies, ...overrides },
        logger: false,
    });
    if (ready) {
        app.lifecycle.start();
        await app.lifecycle.waitForAttempt();
    }
    await app.server.listen({ host: "127.0.0.1", port: 0 });

    return {
        ...app,
        calls,
        port: (app.server.server.address() as AddressInfo).port,
        close: async () => {
            await app.server.close();
            await new Promise<void>((resolve) =>
                upstream.close(() => resolve()),
            );
        },
    };
}

function rawGet(port: number, path: string) {
    return new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = httpRequest({ host: "127.0.0.1", port, path }, (res) => {
            let body = "";
            res.on("data", (chunk) => {
                body += chunk.toString();
            });
            res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
        });
        req.on("error", reject);
        req.end();
    });
}

test("encoded URL delimiters cannot disguise dynamic paths as maintenance-safe static assets", async () => {
    const app = await fixture(false);
    try {
        for (const delimiter of ["%23", "%3f", "%3F"]) {
            const path = `/_next/static/foo${delimiter}/../../../api/transactions`;
            const response = await rawGet(app.port, path);
            assert.equal(response.status, 503, path);
            assert.deepEqual(JSON.parse(response.body), {
                error: "Service unavailable",
                maintenance: true,
            });
        }
        assert.deepEqual(app.calls, []);
    } finally {
        await app.close();
    }
});

test("encoded URL delimiters cannot send canonical core paths to Next in any readiness state", async () => {
    for (const ready of [false, true]) {
        const app = await fixture(ready);
        try {
            for (const delimiter of ["%23", "%3f", "%3F"]) {
                const path = `/_next/static/foo${delimiter}/../../../_core/setup/status`;
                const response = await rawGet(app.port, path);
                assert.equal(response.status, 404, path);
                assert.deepEqual(JSON.parse(response.body), {
                    error: "Not found",
                });
            }
            assert.deepEqual(app.calls, []);
        } finally {
            await app.close();
        }
    }
});

test("ordinary encoded filename delimiters remain intact in proxied static paths", async () => {
    const app = await fixture(false);
    try {
        const path = "/_next/static/name%23part%3Fvalue.js?build=%23current";
        assert.equal((await rawGet(app.port, path)).status, 207);
        assert.deepEqual(app.calls, [path]);
    } finally {
        await app.close();
    }
});

test("entire core prefix is reserved, including unknown routes and non-GET methods", async () => {
    const app = await fixture();
    try {
        for (const url of [
            "/_core",
            "/_core/missing",
            "/_core/missing?secret=yes",
            "/%5fcore/missing",
            "/_core/../dashboard",
            "/_core%2f..%2fdashboard",
        ]) {
            const response = await new Promise<{
                status: number;
                body: string;
            }>((resolve, reject) => {
                const req = httpRequest(
                    {
                        host: "127.0.0.1",
                        port: app.port,
                        method: "POST",
                        path: url,
                    },
                    (res) => {
                        let body = "";
                        res.on("data", (data) => {
                            body += data.toString();
                        });
                        res.on("end", () =>
                            resolve({ status: res.statusCode ?? 0, body }),
                        );
                    },
                );
                req.on("error", reject);
                req.end("unparsed");
            });
            assert.equal(response.status, 404, url);
            assert.deepEqual(JSON.parse(response.body), { error: "Not found" });
        }
        assert.deepEqual(app.calls, []);
    } finally {
        await app.close();
    }
});

test("health is minimal; startup blocks dynamic web, mutations and setup reads while permitting static", async () => {
    let setupReads = 0;
    const app = await fixture(false, {
        hasAdministrator: async () => {
            setupReads++;

            return false;
        },
    });
    try {
        assert.deepEqual(
            (await app.server.inject("/_core/health/live")).json(),
            { status: "ok" },
        );
        assert.equal(
            (await app.server.inject("/_core/health/ready")).statusCode,
            503,
        );
        for (const url of [
            "/api/transactions",
            "/budget",
            "/_core/setup/status",
        ])
            assert.equal((await app.server.inject(url)).statusCode, 503);
        const setup = await app.server.inject("/setup");
        assert.equal(setup.statusCode, 503);
        assert.match(setup.body, /Stash is starting/);
        assert.equal(
            (await app.server.inject("/_next/static/chunk.js")).statusCode,
            207,
        );
        assert.equal(setupReads, 0);
        assert.deepEqual(app.calls, ["/_next/static/chunk.js"]);
    } finally {
        await app.close();
    }
});

test("setup status queries actual admin existence and failures reveal no internals", async () => {
    let mode = 0;
    const app = await fixture(true, {
        hasAdministrator: async () => {
            if (mode === 2)
                throw new Error(
                    "postgres://user:password@private/db SELECT secret",
                );

            return mode === 1;
        },
    });
    try {
        assert.deepEqual(
            (await app.server.inject("/_core/setup/status")).json(),
            { configured: false },
        );
        mode = 1;
        assert.deepEqual(
            (await app.server.inject("/_core/setup/status")).json(),
            { configured: true },
        );
        mode = 2;
        const response = await app.server.inject("/_core/setup/status");
        assert.equal(response.statusCode, 503);
        assert.doesNotMatch(response.body, /password|postgres|SELECT|private/);
        assert.equal(
            (await app.server.inject("/_core/health/ready")).statusCode,
            503,
        );
    } finally {
        await app.close();
    }
});

test("concurrent setup reads share one database lookup", async () => {
    let calls = 0;
    let release: (() => void) | undefined;
    const pending = new Promise<void>((resolve) => {
        release = resolve;
    });
    const app = await fixture(true, {
        hasAdministrator: async () => {
            calls++;
            await pending;

            return true;
        },
    });
    try {
        const requests = Array.from({ length: 30 }, () =>
            app.server.inject("/_core/setup/status"),
        );
        await new Promise((resolve) => setTimeout(resolve, 30));
        assert.equal(calls, 1);
        release?.();
        for (const response of await Promise.all(requests))
            assert.deepEqual(response.json(), { configured: true });
    } finally {
        release?.();
        await app.close();
    }
});

test("local setup admission pressure does not mark a healthy database unavailable", async () => {
    const app = await fixture(true, {
        hasAdministrator: async () => {
            throw Object.assign(new Error("Local admission limit"), {
                code: "CORE_DATABASE_BUSY",
            });
        },
    });
    try {
        assert.equal(
            (await app.server.inject("/_core/setup/status")).statusCode,
            503,
        );
        assert.equal(
            (await app.server.inject("/_core/health/ready")).statusCode,
            200,
        );
        assert.equal((await app.server.inject("/dashboard")).statusCode, 207);
    } finally {
        await app.close();
    }
});

test("real HTTP proxy preserves raw contentless chunks, cookies, status and path without trusting forwarded spoofing", async () => {
    const app = await fixture();
    try {
        const response = await new Promise<{
            status: number;
            cookies: string[];
            body: Buffer;
            forwarded: string;
        }>((resolve, reject) => {
            const req = httpRequest(
                {
                    host: "127.0.0.1",
                    port: app.port,
                    path: "/api/upload?x=%2f&x=2",
                    method: "POST",
                    headers: {
                        host: "stash.local",
                        "x-forwarded-host": "attacker.local",
                        "x-forwarded-proto": "https",
                        "x-forwarded-for": "1.2.3.4",
                        "transfer-encoding": "chunked",
                    },
                },
                (res) => {
                    const chunks: Buffer[] = [];
                    res.on("data", (chunk: Buffer) => chunks.push(chunk));
                    res.on("end", () =>
                        resolve({
                            status: res.statusCode ?? 0,
                            cookies: res.headers["set-cookie"] ?? [],
                            body: Buffer.concat(chunks),
                            forwarded: String(
                                res.headers["x-forwarded-result"],
                            ),
                        }),
                    );
                },
            );
            req.on("error", reject);
            req.write(Buffer.from([0, 1, 255]));
            req.end(Buffer.from("{not JSON}"));
        });
        assert.equal(response.status, 207);
        assert.deepEqual(response.cookies, [
            "one=1; Path=/; HttpOnly",
            "two=2; Path=/",
        ]);
        assert.deepEqual(
            response.body,
            Buffer.concat([
                Buffer.from([0, 1, 255]),
                Buffer.from("{not JSON}"),
            ]),
        );
        assert.equal(response.forwarded, "stash.local|http|127.0.0.1");
        assert.deepEqual(app.calls, ["/api/upload?x=%2f&x=2"]);
    } finally {
        await app.close();
    }
});

test("proxy forwards a first chunk before the upload completes", async () => {
    const app = await fixture();
    try {
        await new Promise<void>((resolve, reject) => {
            const req = httpRequest(
                {
                    host: "127.0.0.1",
                    port: app.port,
                    path: "/stream",
                    method: "POST",
                },
                (res) => {
                    res.once("data", (chunk: Buffer) => {
                        assert.equal(chunk.toString(), "first");
                        req.end("last");
                    });
                    res.on("end", resolve);
                },
            );
            req.setTimeout(1500, () =>
                req.destroy(new Error("Stream was buffered")),
            );
            req.on("error", reject);
            req.write("first");
        });
    } finally {
        await app.close();
    }
});

test("configuration restricts the upstream to numeric loopback and validates public port", () => {
    assert.equal(readConfig({}).port, 6350);
    for (const NEXT_ORIGIN of [
        "http://example.com",
        "http://127.0.0.1.evil",
        "http://user:secret@127.0.0.1",
        "http://127.0.0.1:6351/path",
        "https://127.0.0.1",
        "http://localhost",
    ])
        assert.throws(() => readConfig({ NEXT_ORIGIN }));
    assert.throws(() => readConfig({ PORT: "123bad" }));
});
