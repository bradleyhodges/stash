import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as settle } from "node:timers/promises";

test("independent monitor uses fixed schedules without overlap and drains on pause", async () => {
    const module = await import("../../src/services/pro/monitor.js").catch(
        () => null,
    );
    assert.ok(module?.createProMonitor);
    let now = 0;
    let nextId = 0;
    const timers = new Map<number, { due: number; run: () => void }>();
    const calls: string[] = [];
    let running = 0;
    const scheduler = {
        now: () => now,
        set: (run: () => void, ms: number) => {
            const id = ++nextId;
            timers.set(id, { due: now + ms, run });

            return id;
        },
        clear: (id: unknown) => {
            timers.delete(id as number);
        },
    };
    const tick = async (ms: number) => {
        now += ms;
        for (const [id, timer] of [...timers])
            if (timer.due <= now) {
                timers.delete(id);
                timer.run();
            }
        await settle();
        await settle();
    };
    const monitor = module.createProMonitor(
        {
            heartbeat: async () => {
                assert.equal(running++, 0);
                calls.push("heartbeat");
                await settle();
                running--;
            },
            refreshEntitlement: async () => {
                assert.equal(running++, 0);
                calls.push("entitlement");
                await settle();
                running--;
            },
        },
        { scheduler },
    );
    assert.equal(timers.size, 0);
    monitor.start();
    await tick(0);
    assert.deepEqual(calls, ["heartbeat", "entitlement"]);
    await tick(60000);
    assert.deepEqual(calls, ["heartbeat", "entitlement", "heartbeat"]);
    const release = await monitor.pause({});
    await tick(3600000);
    assert.equal(calls.length, 3);
    release();
    await tick(0);
    assert.equal(calls.filter((x) => x === "entitlement").length, 2);
    await monitor.stop();
    await tick(3600000);
    const count = calls.length;
    await tick(60000);
    assert.equal(calls.length, count);
    monitor.start();
    await tick(0);
    assert.ok(calls.length > count);
    await monitor.close();
    assert.equal(timers.size, 0);
    assert.throws(() => monitor.start());
});

test("pause cancels and drains an active monitor tick without calling service.pause", async () => {
    const module = await import("../../src/services/pro/monitor.js").catch(
        () => null,
    );
    assert.ok(module?.createProMonitor);
    let started: () => void = () => {};
    const began = new Promise<void>((resolve) => {
        started = resolve;
    });
    let ended = false;
    const service = {
        heartbeat: async (signal?: AbortSignal) => {
            started();
            await new Promise<void>((resolve) =>
                signal?.addEventListener(
                    "abort",
                    () => {
                        ended = true;
                        resolve();
                    },
                    { once: true },
                ),
            );
        },
        refreshEntitlement: async () => {
            throw new Error("should not run while paused");
        },
        pause: async () => {
            throw new Error("must not call service pause");
        },
    };
    const monitor = module.createProMonitor(service);
    monitor.start();
    await began;
    const release = await monitor.pause({});
    assert.ok(ended);
    assert.equal(monitor.getState().active, false);
    release();
    await monitor.close();
});
