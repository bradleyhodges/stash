import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { readConfig } from "../src/config.js";
import { buildServer } from "../src/server.js";

test("maintenance drains actual core handlers after client abort and retains health, static and progress reads", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "stash-maintenance-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(join(root, "chunks"));
    await writeFile(join(root, "chunks", "test.js"), "static-fixture");
    let started!: () => void, release!: () => void;
    const entered = new Promise<void>((resolve) => {
        started = resolve;
    });
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    let writes = 0,
        captured = false;
    const events: string[] = [];
    const app = await buildServer({
        config: readConfig({ PORT: "6350", HEALTH_INTERVAL_MS: "10" }),
        logger: false,
        dependencies: {
            probe: async () => {},
            migrate: async () => {},
            hasAdministrator: async () => true,
            quiesceWeb: async () => {
                events.push("database:quiet");
            },
            close: async () => {},
        },
        webControl: {
            supported: true,
            pause: async () => {
                events.push("web:pause");
            },
            resume: async () => {
                events.push("web:resume");
            },
            close: () => {},
        },
        staticRoots: { static: root, public: root },
        admin: {
            authorize: async () => {},
            routes: async (scope) => {
                scope.post("/mutate", async () => {
                    started();
                    await held;
                    writes++;

                    return { ok: true };
                });
                scope.get(
                    "/progress",
                    { config: { maintenanceRead: true } },
                    async () => ({ progress: true }),
                );
            },
        },
    });
    t.after(() => app.server.close());
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    const origin = await app.server.listen({ host: "127.0.0.1", port: 0 });
    const client = request(`${origin}/_core/admin/mutate`, { method: "POST" });
    client.on("error", () => {});
    client.end();
    await entered;
    client.destroy();
    const snapshot = app.maintenance.snapshot(async () => {
        captured = true;
        assert.equal(writes, 1);
        events.push("capture");
    }, new AbortController().signal);
    await delay(20);
    assert.equal(captured, false);
    assert.equal(
        (await app.server.inject("/_core/health/live")).statusCode,
        200,
    );
    assert.equal(
        (await app.server.inject("/_core/health/ready")).statusCode,
        503,
    );
    assert.equal(
        (await app.server.inject("/_core/maintenance/status")).json()
            .maintenance,
        true,
    );
    assert.equal(
        (await app.server.inject("/_core/admin/progress")).statusCode,
        200,
    );
    assert.equal(
        (await app.server.inject("/_next/static/chunks/test.js")).body,
        "static-fixture",
    );
    assert.equal((await app.server.inject("/dashboard")).statusCode, 503);
    assert.equal(
        (
            await app.server.inject({
                url: "/_core/admin/mutate",
                method: "POST",
            })
        ).statusCode,
        503,
    );
    release();
    await snapshot;
    assert.deepEqual(events, [
        "web:pause",
        "database:quiet",
        "capture",
        "web:resume",
    ]);
    assert.equal(
        (await app.server.inject("/_core/health/ready")).statusCode,
        200,
    );
});

test(
    "shutdown drains a disconnected core mutation before closing its resources",
    {
        timeout: 5_000,
    },
    async () => {
        let entered!: () => void, release!: () => void;
        const started = new Promise<void>((resolve) => {
            entered = resolve;
        });
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        let handlerSettled = false,
            resourcesClosed = false,
            closed = false;
        const app = await buildServer({
            config: readConfig({ SHUTDOWN_GRACE_MS: "1000" }),
            logger: false,
            dependencies: {
                probe: async () => {},
                migrate: async () => {},
                hasAdministrator: async () => true,
                close: async () => {
                    resourcesClosed = true;
                },
            },
            admin: {
                authorize: async () => {},
                routes: async (scope) => {
                    scope.post("/mutate", async () => {
                        entered();
                        await held;
                        handlerSettled = true;

                        return { ok: true };
                    });
                },
            },
        });
        app.lifecycle.start();
        await app.lifecycle.waitForAttempt();
        const origin = await app.server.listen({ host: "127.0.0.1", port: 0 });
        const client = request(`${origin}/_core/admin/mutate`, {
            method: "POST",
        });
        client.on("error", () => {});
        client.end();
        await started;
        client.destroy();
        const closing = app.server.close().then(() => {
            closed = true;
        });
        try {
            await delay(25);
            assert.equal(handlerSettled, false);
            assert.equal(closed, false);
            assert.equal(resourcesClosed, false);
        } finally {
            release();
            await closing;
        }
        assert.equal(handlerSettled, true);
        assert.equal(resourcesClosed, true);
    },
);
