import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { createMaintenance, MaintenanceError } from "../src/maintenance.js";
import { createBackupSnapshot } from "../src/services/backups/jobs.js";

function fixture(
    overrides: Partial<Parameters<typeof createMaintenance>[0]> = {},
) {
    const events: string[] = [];
    const controller = createMaintenance({
        isReady: () => true,
        web: {
            supported: true,
            pause: async () => {
                events.push("web:pause");
            },
            resume: async () => {
                events.push("web:resume");
            },
            close: () => {},
        },
        pauseJobs: async () => {
            events.push("jobs:pause");

            return () => {
                events.push("jobs:resume");
            };
        },
        pauseLifecycle: async () => {
            events.push("lifecycle:pause");

            return () => {
                events.push("lifecycle:resume");
            };
        },
        pauseProxy: async () => {
            events.push("proxy:pause");

            return () => {
                events.push("proxy:resume");
            };
        },
        quiesceDatabase: async () => {
            events.push("database:quiet");
        },
        drainMs: 200,
        snapshotMs: 200,
        resumeMs: 200,
        ...overrides,
    });

    return { controller, events };
}

test("backup waits for an import beyond the web drain deadline without blocking requests", async () => {
    const { controller, events } = fixture({ drainMs: 10 });
    const signal = new AbortController().signal;
    const snapshot = createBackupSnapshot(
        {
            pause: async (options) => {
                assert.equal(options.excludeRunId, "backup");
                assert.equal(options.signal, signal);
                await delay(25);
                events.push("import:finished");

                return () => {
                    events.push("scheduler:resume");
                };
            },
        },
        controller,
    );

    const backup = snapshot(
        async () => {
            assert.equal(controller.state.active, true);

            return 42;
        },
        signal,
        { runId: "backup" },
    );

    // An overlapping bank import must not spend the web drain budget
    assert.equal(controller.state.active, false);
    assert.equal(await controller.trackOperation(async () => "ready"), "ready");
    assert.equal(await backup, 42);
    assert.equal(events[0], "import:finished");
    assert.equal(events.at(-1), "scheduler:resume");
    assert.equal(controller.state.active, false);
    await controller.close();
});

test("a failed backup releases its scheduler pause and recovery bypasses the extra wait", async () => {
    const { controller } = fixture();
    let pauses = 0;
    const snapshot = createBackupSnapshot(
        {
            pause: async () => {
                pauses++;

                return () => {
                    pauses--;
                };
            },
        },
        controller,
    );
    const signal = new AbortController().signal;
    await assert.rejects(
        snapshot(
            async () => {
                assert.equal(pauses, 1);
                throw new Error("capture failed");
            },
            signal,
            { runId: "backup" },
        ),
        MaintenanceError,
    );
    assert.equal(pauses, 0);
    assert.equal(await snapshot(async () => pauses, signal, {}), 0);
    await controller.close();
});

test("snapshot gates admissions and drains active handlers before stopping web and capturing", async () => {
    const { controller, events } = fixture();
    const finish = controller.enter();
    let captured = false;
    const snapshot = controller.snapshot(
        async () => {
            captured = true;
            events.push("capture");

            return 42;
        },
        new AbortController().signal,
        { excludeRunId: "backup" },
    );
    assert.equal(controller.state.active, true);
    assert.throws(() => controller.enter(), MaintenanceError);
    await delay(10);
    assert.equal(captured, false);
    assert.equal(events.includes("web:pause"), false);
    finish();
    assert.equal(await snapshot, 42);
    assert.ok(events.indexOf("web:pause") < events.indexOf("capture"));
    assert.ok(events.indexOf("web:resume") > events.indexOf("capture"));
    assert.equal(controller.state.active, false);
    await controller.close();
});

test("snapshot failure diagnostics preserve capture and resume causes with the run identity", async () => {
    const captureError = new Error("database dump failed");
    const resumeError = new Error("web process did not restart");
    const reports: unknown[][] = [];
    const { controller } = fixture({
        web: {
            supported: true,
            pause: async () => {},
            resume: async () => {
                throw resumeError;
            },
            close: () => {},
        },
        report: (...args) => {
            reports.push(args);
        },
    });
    await assert.rejects(
        controller.snapshot(
            async () => {
                throw captureError;
            },
            new AbortController().signal,
            { excludeRunId: "backup-run" },
        ),
        (error: unknown) => {
            assert.ok(error instanceof MaintenanceError);
            assert.ok(error.cause instanceof AggregateError);
            assert.equal(error.cause.errors[0].cause, captureError);
            assert.equal(error.cause.errors[1], resumeError);
            return true;
        },
    );
    assert.deepEqual(reports[0]?.[2], {
        runId: "backup-run",
        phase: "resuming",
    });
    await controller.close();
});

test("snapshot failure and cancellation resume web before releasing jobs or admission", async () => {
    for (const mode of ["failure", "cancel", "deadline"] as const) {
        const { controller, events } = fixture({ snapshotMs: 15 });
        const abort = new AbortController();
        const result = controller.snapshot(async (signal) => {
            if (mode === "failure") throw new Error("secret error");
            if (mode === "cancel") abort.abort();
            await new Promise<void>((resolve) =>
                signal.aborted
                    ? resolve()
                    : signal.addEventListener("abort", () => resolve(), {
                          once: true,
                      }),
            );
            events.push("capture:settled");
            signal.throwIfAborted();
        }, abort.signal);
        await assert.rejects(result, MaintenanceError);
        assert.ok(events.indexOf("web:resume") < events.indexOf("jobs:resume"));
        assert.equal(controller.state.active, false);
        await controller.close();
    }
});

test("an unresolved recovery journal keeps all writers stopped even after request cancellation", async () => {
    for (const cancelled of [false, true]) {
        const { controller, events } = fixture();
        const abort = new AbortController();
        await assert.rejects(
            controller.snapshot(async () => {
                if (cancelled) abort.abort();
                throw new MaintenanceError("recovery_required");
            }, abort.signal),
            (error: unknown) =>
                error instanceof MaintenanceError &&
                error.code === "recovery_required",
        );
        assert.equal(controller.state.phase, "failed");
        assert.equal(controller.state.active, true);
        assert.equal(
            events.some((event) => event.endsWith(":resume")),
            false,
        );
        assert.throws(() => controller.enter(), MaintenanceError);
        await controller.close();
    }
});

test("external Next and nested snapshots fail clearly without pretending to be consistent", async () => {
    const unsupported = fixture({
        web: {
            supported: false,
            pause: async () => {
                throw new Error("should not run");
            },
            resume: async () => {},
            close: () => {},
        },
    });
    await assert.rejects(
        unsupported.controller.snapshot(
            async () => {},
            new AbortController().signal,
        ),
        (error: unknown) =>
            error instanceof MaintenanceError && error.code === "unsupported",
    );
    assert.equal(unsupported.controller.state.active, false);
    const f = fixture();
    await f.controller.snapshot(async () => {
        await assert.rejects(
            f.controller.snapshot(async () => {}, new AbortController().signal),
            (error: unknown) =>
                error instanceof MaintenanceError && error.code === "busy",
        );
    }, new AbortController().signal);
    await f.controller.close();
});

test("failed pause acknowledgments still request resume; failed resume keeps admissions closed", async () => {
    const events: string[] = [];
    const failedPause = fixture({
        web: {
            supported: true,
            pause: async () => {
                throw new Error("lost ack");
            },
            resume: async () => {
                events.push("resumed");
            },
            close: () => {},
        },
    });
    await assert.rejects(
        failedPause.controller.snapshot(
            async () => assert.fail("must not capture"),
            new AbortController().signal,
        ),
        MaintenanceError,
    );
    assert.deepEqual(events, ["resumed"]);
    assert.equal(failedPause.controller.state.active, false);
    await failedPause.controller.close();
    const failedResume = fixture({
        web: {
            supported: true,
            pause: async () => {},
            resume: async () => {
                throw new Error("failed restart");
            },
            close: () => {},
        },
    });
    await assert.rejects(
        failedResume.controller.snapshot(
            async () => {},
            new AbortController().signal,
        ),
        (error: unknown) =>
            error instanceof MaintenanceError && error.code === "resume_failed",
    );
    assert.equal(failedResume.controller.state.phase, "failed");
    assert.throws(() => failedResume.controller.enter(), MaintenanceError);
    assert.equal(failedResume.events.includes("jobs:resume"), false);
    await failedResume.controller.close();
});
