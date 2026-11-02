import assert from "node:assert/strict";
import { test } from "node:test";

import { readConfig } from "../../src/config.js";
import { buildServer } from "../../src/server.js";

test("core stops claims and drains jobs before closing resource pools", async () => {
    const events: string[] = [];
    const app = await buildServer({
        config: readConfig({}),
        logger: false,
        dependencies: {
            probe: async () => {},
            migrate: async () => {},
            hasAdministrator: async () => false,
            close: async () => {
                events.push("resources");
            },
        },
        background: {
            stop: () => {
                events.push("stop-jobs");
            },
            close: async () => {
                events.push("drain-jobs");
            },
        },
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    await app.server.ready();
    await app.server.close();
    assert.deepEqual(events, ["stop-jobs", "drain-jobs", "resources"]);
});
