import assert from "node:assert/strict";
import { test } from "node:test";

import { createBackgroundServices } from "../src/services/background.js";

test("failed service drain unwinds previous barriers and keeps the backup run exempt", async () => {
    const events: string[] = [];
    const background = createBackgroundServices(
        {
            start() {},
            stop() {},
            close: async () => {},
            pause: async (context) => {
                assert.equal(context.excludeRunId, "backup-run");
                events.push("jobs:pause");

                return () => {
                    events.push("jobs:resume");
                };
            },
        },
        {
            start() {},
            stop: async () => {},
            close: async () => {},
            pause: async () => {
                events.push("monitor:pause");

                return () => {
                    events.push("monitor:resume");
                };
            },
        },
        {
            pause: async () => {
                throw new Error("drain failed");
            },
        },
    );
    await assert.rejects(
        background.pause({
            excludeRunId: "backup-run",
            signal: new AbortController().signal,
        }),
        /drain failed/,
    );
    assert.deepEqual(events, [
        "jobs:pause",
        "monitor:pause",
        "monitor:resume",
        "jobs:resume",
    ]);
    await background.close();
});

test("shutdown waits for all background owners and retains failures", async () => {
    let release!: () => void;
    const stopped = new Promise<void>((resolve) => {
        release = resolve;
    });
    let jobsClosed = false,
        monitorClosed = false,
        finished = false;
    const background = createBackgroundServices(
        {
            start() {},
            stop() {},
            close: async () => {
                jobsClosed = true;
                throw new Error("jobs failed");
            },
            pause: async () => () => {},
        },
        {
            start() {},
            stop: () => stopped,
            close: async () => {
                await stopped;
                monitorClosed = true;
            },
            pause: async () => () => {},
        },
        { pause: async () => () => {} },
    );
    background.stop();
    const closing = background.close().finally(() => {
        finished = true;
    });
    await Promise.resolve();
    assert.equal(jobsClosed, true);
    assert.equal(finished, false);
    release();
    await assert.rejects(closing, AggregateError);
    assert.equal(monitorClosed, true);
});
