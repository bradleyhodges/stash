import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";

import { MaintenanceError } from "../src/maintenance.js";
import { createSupervisorControl } from "../src/supervisor-control.js";

test("private IPC accepts only matching acknowledgments and cleans pending requests", async () => {
    const channel = Object.assign(new EventEmitter(), {
        connected: true,
        send(message: unknown, callback: (error: Error | null) => void) {
            const value = message as { id: string; action: string };
            callback(null);
            queueMicrotask(() => {
                channel.emit("message", {
                    type: "stash:maintenance-result",
                    version: 1,
                    id: "wrong",
                    ok: true,
                    state: "paused",
                });
                channel.emit("message", {
                    type: "stash:maintenance-result",
                    version: 1,
                    id: value.id,
                    ok: true,
                    state: value.action === "pause" ? "paused" : "running",
                });
            });

            return true;
        },
    });
    const control = createSupervisorControl({ channel, supervised: true });
    await control.pause("test-token", new AbortController().signal);
    await control.resume("test-token", new AbortController().signal);
    control.close();
    assert.equal(channel.listenerCount("message"), 0);
});

test("external Next and disconnected IPC reject safely, and callers can cancel waits", async () => {
    const channel = Object.assign(new EventEmitter(), {
        connected: true,
        send(_value: unknown, callback: (error: Error | null) => void) {
            callback(null);

            return true;
        },
    });
    const unsupported = createSupervisorControl({ channel, supervised: false });
    await assert.rejects(
        unsupported.pause("token", new AbortController().signal),
        (error: unknown) =>
            error instanceof MaintenanceError && error.code === "unsupported",
    );
    unsupported.close();
    const control = createSupervisorControl({ channel, supervised: true });
    const abort = new AbortController();
    const request = control.pause("token", abort.signal);
    abort.abort();
    await assert.rejects(request, MaintenanceError);
    const pending = control.pause("token", new AbortController().signal);
    channel.emit("disconnect");
    await assert.rejects(pending, MaintenanceError);
    control.close();
});
