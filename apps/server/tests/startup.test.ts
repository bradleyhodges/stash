import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { readConfig } from "../src/config.js";
import { createLifecycle } from "../src/lifecycle.js";
import { buildServer } from "../src/server.js";
import { createStartupProgress } from "../src/startup.js";
import { startupHtml } from "../src/startup-page.js";

test("startup estimates use observed completed work and disappear while blocked or waiting on web", () => {
    let time = 0;
    const progress = createStartupProgress(() => time);
    assert.equal(progress.snapshot().percent, 0);
    assert.equal(progress.snapshot().estimateSeconds, null);
    progress.update({ phase: "migrations", completed: 0, total: 15 });
    time = 10_000;
    progress.update({ phase: "migrations", completed: 3, total: 15 });
    assert.equal(progress.snapshot().percent, 55);
    assert.equal(progress.snapshot().tasks[0]?.status, "complete");
    assert.equal(
        progress.snapshot().tasks[2]?.detail,
        "3 of 15 updates checked",
    );
    assert.equal(progress.snapshot().estimateSeconds, 40);
    progress.retry(60_000);
    assert.equal(progress.snapshot().retrySeconds, 60);
    assert.equal(progress.snapshot().estimateSeconds, null);
    assert.equal(progress.snapshot().tasks[2]?.status, "waiting");
    time += 10_000;
    assert.equal(progress.snapshot().retrySeconds, 50);
    progress.phase("web");
    assert.equal(progress.snapshot().percent, 75);
    assert.equal(progress.snapshot().estimateSeconds, null);
    progress.finish();
    assert.equal(progress.snapshot().percent, 100);
    assert.ok(
        progress.snapshot().tasks.every((task) => task.status === "complete"),
    );
    progress.reset();
    assert.equal(progress.snapshot().percent, 0);
    assert.equal(progress.snapshot().ready, false);
});

test("supervised startup does not become ready or rerun migrations while the web process is compiling", async () => {
    let ready = false;
    let migrations = 0;
    const lifecycle = createLifecycle(
        {
            probe: async () => {},
            migrate: async (_signal, progress) => {
                migrations++;
                progress?.({ phase: "recovery" });
                progress?.({ phase: "migrations", completed: 15, total: 15 });
            },
            webReady: async () => ready,
            hasAdministrator: async () => true,
            close: async () => {},
        },
        {
            connectivityRetryMs: 10,
            migrationRetryMs: 60,
            healthIntervalMs: 10,
            shutdownTimeoutMs: 100,
        },
    );
    try {
        lifecycle.start();
        await lifecycle.waitForAttempt();
        assert.equal(lifecycle.state.ready, false);
        assert.equal(lifecycle.state.phase, "web");
        assert.equal(lifecycle.progress.snapshot().percent, 75);
        ready = true;
        await new Promise((resolve) => setTimeout(resolve, 1100));
        assert.equal(lifecycle.state.ready, true);
        assert.equal(lifecycle.progress.snapshot().percent, 100);
        assert.equal(migrations, 1);
    } finally {
        await lifecycle.close();
    }
});

test("startup status is available before migrations, with no raw errors; page scripts use exact CSP hashes", async () => {
    const app = await buildServer({
        config: readConfig({}),
        logger: false,
        dependencies: {
            probe: async () => {},
            migrate: async (_signal, progress) => {
                progress?.({ phase: "recovery" });
                throw new Error("private database password SQL /data/secrets");
            },
            hasAdministrator: async () => false,
            close: async () => {},
        },
    });
    try {
        const before = await app.server.inject("/_core/startup/status");
        assert.equal(before.statusCode, 200);
        assert.equal(before.headers["cache-control"], "no-store");
        assert.equal(before.json().percent, 0);
        app.lifecycle.start();
        await app.lifecycle.waitForAttempt();
        const response = await app.server.inject("/_core/startup/status");
        assert.equal(response.statusCode, 200);
        assert.equal(response.json().tasks[1].status, "waiting");
        assert.doesNotMatch(response.body, /password|SQL|secrets/);
        const page = await app.server.inject("/auth");
        assert.equal(page.statusCode, 503);
        assert.equal(page.body, startupHtml);
        assert.equal(page.headers["cache-control"], "no-store");
        assert.equal(page.headers["retry-after"], "10");
        assert.match(page.body, /<progress/);
        assert.match(page.body, /Check and apply database updates/);
        const csp = String(page.headers["content-security-policy"]);
        for (const tag of ["script", "style"]) {
            const source = page.body.match(
                new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`),
            )?.[1];
            assert.ok(source);
            assert.ok(
                csp.includes(
                    `'sha512-${createHash("sha512").update(source).digest("base64")}'`,
                ),
            );
        }
        assert.match(csp, /connect-src 'self'/);
        assert.doesNotMatch(csp, /unsafe-inline/);
        for (const task of response.json().tasks) {
            assert.ok(page.body.includes(`id="task-${task.id}"`));
        }
        const mutation = await app.server.inject({
            method: "POST",
            url: "/_core/startup/status",
        });
        assert.equal(mutation.statusCode, 404);
    } finally {
        await app.server.close();
    }
});
