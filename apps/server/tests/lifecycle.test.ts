import assert from "node:assert/strict";
import { test } from "node:test";

import { createLifecycle, type RuntimeDependencies } from "../src/lifecycle.js";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
async function until(predicate: () => boolean) {
    for (let count = 0; count < 100; count++) {
        if (predicate()) return;
        await tick();
    }
    assert.fail("Lifecycle did not settle");
}
function dependencies(
    overrides: Partial<RuntimeDependencies> = {},
): RuntimeDependencies {
    return {
        probe: async () => {},
        migrate: async () => {},
        hasAdministrator: async () => false,
        close: async () => {},
        ...overrides,
    };
}
const options = {
    connectivityRetryMs: 10,
    migrationRetryMs: 60,
    healthIntervalMs: 10,
    shutdownTimeoutMs: 100,
};

test("snapshot pause suspends dependency probes and migration retries until resumed", async () => {
    let probes = 0;
    let migrations = 0;
    const lifecycle = createLifecycle(
        dependencies({
            probe: async () => {
                probes++;
            },
            migrate: async () => {
                migrations++;
            },
        }),
        options,
    );
    lifecycle.start();
    await lifecycle.waitForAttempt();
    assert.equal(typeof lifecycle.pause, "function");
    const resume = await lifecycle.pause(new AbortController().signal);
    lifecycle.markUnavailable();
    const initial = probes;
    for (let i = 0; i < 6; i++) await tick();
    assert.equal(probes, initial);
    assert.equal(migrations, 1);
    resume();
    await until(() => migrations === 2);
    await lifecycle.close();
});

test("starts unavailable and recovers from connectivity failure without overlapping initialization", async () => {
    let online = false;
    let probes = 0;
    let active = 0;
    let maximum = 0;
    let migrations = 0;
    const lifecycle = createLifecycle(
        dependencies({
            probe: async () => {
                probes++;
                active++;
                maximum = Math.max(active, maximum);
                await tick();
                active--;
                if (!online) throw new Error("postgres://secret");
            },
            migrate: async () => {
                migrations++;
                await tick();
            },
        }),
        options,
    );
    assert.equal(lifecycle.state.ready, false);
    lifecycle.start();
    lifecycle.start();
    await until(() => probes >= 2);
    assert.equal(lifecycle.state.ready, false);
    online = true;
    await until(() => lifecycle.state.ready);
    online = false;
    await until(() => !lifecycle.state.ready);
    online = true;
    await until(() => lifecycle.state.ready);
    await lifecycle.close();
    assert.equal(maximum, 1);
    assert.equal(migrations, 2);
    const stopped = probes;
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(probes, stopped);
});

test("migration failure retries more slowly and cannot become ready before success", async () => {
    const attempts: number[] = [];
    const lifecycle = createLifecycle(
        dependencies({
            migrate: async () => {
                attempts.push(Date.now());
                if (attempts.length === 1) throw new Error("secret SQL");
            },
        }),
        options,
    );
    lifecycle.start();
    await until(() => attempts.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(lifecycle.state.ready, false);
    assert.equal(attempts.length, 1);
    await until(() => lifecycle.state.ready);
    assert.ok((attempts[1] ?? 0) - (attempts[0] ?? 0) >= 50);
    await lifecycle.close();
});

test("shutdown aborts in-flight initialization, closes once, and cannot resurrect readiness", async () => {
    let finish: (() => void) | undefined;
    let closed = 0;
    let signal: AbortSignal | undefined;
    const lifecycle = createLifecycle(
        dependencies({
            migrate: async (value) => {
                signal = value;
                await new Promise<void>((resolve) => {
                    finish = resolve;
                });
            },
            close: async () => {
                closed++;
            },
        }),
        options,
    );
    lifecycle.start();
    await until(() => !!finish);
    await Promise.all([lifecycle.close(), lifecycle.close()]);
    assert.equal(closed, 1);
    assert.equal(signal?.aborted, true);
    finish?.();
    await tick();
    assert.equal(lifecycle.state.ready, false);
    assert.equal(lifecycle.state.phase, "stopping");
});

test("reconnection revalidates schema through migrations before declaring readiness", async () => {
    let available = true;
    let schema = true;
    let attempts = 0;
    const lifecycle = createLifecycle(
        dependencies({
            probe: async () => {
                if (!available) throw new Error("offline");
            },
            migrate: async () => {
                attempts++;
                if (!schema) throw new Error("schema unavailable");
            },
        }),
        options,
    );
    lifecycle.start();
    await until(() => lifecycle.state.ready);
    available = false;
    await until(() => !lifecycle.state.ready);
    schema = false;
    available = true;
    await until(() => attempts >= 2);
    assert.equal(lifecycle.state.ready, false);
    schema = true;
    await until(() => lifecycle.state.ready);
    await lifecycle.close();
});

export { dependencies, until };

test("initialization keeps public diagnostic categories free of exception text", async () => {
    for (const [error, expected] of [
        [
            Object.assign(new Error("secret SQL postgres://private"), {
                code: "42501",
            }),
            { category: "permission_denied", code: "42501" },
        ],
        [
            Object.assign(new Error("secret path"), {
                code: "ERR_MODULE_NOT_FOUND",
            }),
            { category: "dependency_missing", code: "ERR_MODULE_NOT_FOUND" },
        ],
        [
            new Error("Migration checksum changed: 0003-instance-config.sql"),
            { category: "checksum_mismatch" },
        ],
        [
            new Error("Credential migration requires STASH_ENCRYPTION_KEY"),
            { category: "encryption_key_missing" },
        ],
        [
            new Error("secret SQL postgres://private"),
            { category: "dependency_failure" },
        ],
        [
            Object.assign(new Error("secret SQL"), { code: "secret-password" }),
            { category: "dependency_failure" },
        ],
    ] as const) {
        let diagnostic: unknown;
        const lifecycle = createLifecycle(
            dependencies({
                migrate: async () => {
                    throw error;
                },
            }),
            options,
            (_phase, detail) => {
                diagnostic = detail;
            },
        );
        lifecycle.start();
        await lifecycle.waitForAttempt();
        await lifecycle.close();
        assert.deepEqual(diagnostic, expected);
        assert.doesNotMatch(
            JSON.stringify(diagnostic),
            /secret|SQL|private|postgres/,
        );
    }
});

test("lifecycle retains the original failure and retry timing alongside its public category", async () => {
    const error = new Error("Migration checksum changed: 0017-accounts.sql");
    let reported: unknown;
    let retry: number | undefined;
    const lifecycle = createLifecycle(
        dependencies({
            migrate: async () => {
                throw error;
            },
        }),
        options,
        (_phase, _diagnostic, cause, retryAfterMs) => {
            reported = cause;
            retry = retryAfterMs;
        },
    );
    lifecycle.start();
    await lifecycle.waitForAttempt();
    await lifecycle.close();
    assert.equal(reported, error);
    assert.equal(retry, options.migrationRetryMs);
});
