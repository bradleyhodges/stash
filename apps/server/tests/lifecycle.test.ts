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
