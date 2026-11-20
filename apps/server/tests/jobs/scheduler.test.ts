import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import type {
    JobClaim,
    JobCompletion,
    JobStore,
} from "@repo/database/jobs/types";
import type { LogDetails } from "@repo/observability/log-record";

import { createJobRuntime } from "../../src/jobs/scheduler.js";
import type { JobDefinition, JobResult } from "../../src/jobs/types.js";

test("snapshot pause drains other work, excludes its own run, and keeps leases alive", async () => {
    const held = deferred<JobResult>();
    const entered = deferred<void>();
    let releasePause: (() => void) | undefined;
    let renewalCount = 0;
    const claims: JobClaim[] = [
        { id: "other", jobId: "other", group: "other", token: randomUUID() },
        { id: "backup", jobId: "backup", group: "backup", token: randomUUID() },
        { id: "later", jobId: "other", group: "other", token: randomUUID() },
    ];
    const store: JobStore = {
        initialize: async () => {},
        dispatch: async () => {},
        prune: async () => {},
        claim: async (_owner, excluded) => {
            const index = claims.findIndex(
                (claim) => !excluded.includes(claim.group),
            );

            return index < 0 ? null : (claims.splice(index, 1)[0] ?? null);
        },
        renew: async () => {
            renewalCount++;

            return { owned: true, cancelRequested: false };
        },
        finish: async () => true,
    };
    const metadata = {
        label: "test",
        description: "test",
        schedule: "* * * * *",
        timezone: "UTC",
        timeoutMs: 2000,
    };
    const runtime = createJobRuntime({
        store,
        isReady: () => true,
        heartbeatMs: 5,
        definitions: [
            {
                ...metadata,
                id: "other",
                group: "other",
                run: async () => held.promise,
            },
            {
                ...metadata,
                id: "backup",
                group: "backup",
                run: async ({ signal, runId }) => {
                    releasePause = await runtime.pause({
                        excludeRunId: runId,
                        signal,
                    });
                    entered.resolve();

                    return { status: "completed" };
                },
            },
        ],
    });
    assert.equal(typeof runtime.pause, "function");
    await runtime.tick();
    await delay(25);
    assert.equal(Boolean(releasePause), false);
    assert.ok(renewalCount > 2);
    held.resolve({ status: "completed" });
    await entered.promise;
    await runtime.tick();
    assert.equal(claims.length, 1);
    assert.ok(releasePause);
    releasePause();
    await runtime.tick();
    await runtime.close();
    assert.equal(claims.length, 0);
});

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
        resolve = done;
    });

    return { promise, resolve };
}
function fixture(
    run: JobDefinition["run"],
    overrides: {
        ready?: boolean;
        timeoutMs?: number;
        report?: (event: string, jobId?: string, details?: LogDetails) => void;
    } = {},
) {
    const queue: JobClaim[] = [1, 2].map((id) => ({
        id: String(id),
        jobId: "fixture",
        group: "shared",
        token: randomUUID(),
    }));
    const completed: JobCompletion[] = [];
    let ready = overrides.ready ?? true;
    let owned = true;
    let cancelRequested = false;
    let initialized = 0;
    let pruned = 0;
    let claims = 0;
    const store: JobStore = {
        initialize: async () => {
            initialized++;
        },
        dispatch: async () => {},
        claim: async (_owner, excluded) => {
            claims++;

            return excluded.includes("shared") ? null : (queue.shift() ?? null);
        },
        renew: async () => ({ owned, cancelRequested }),
        finish: async (_claim, result) => {
            completed.push(result);

            return owned;
        },
        prune: async () => {
            pruned++;
        },
    };
    const definition: JobDefinition = {
        id: "fixture",
        label: "Fixture",
        description: "Fixture",
        schedule: "* * * * *",
        timezone: "UTC",
        group: "shared",
        timeoutMs: overrides.timeoutMs ?? 1000,
        run,
    };
    const runtime = createJobRuntime({
        store,
        definitions: [definition],
        isReady: () => ready,
        heartbeatMs: 5,
        pollMs: 1000,
        report: overrides.report ?? (() => {}),
    });

    return {
        runtime,
        completed,
        queue,
        setReady: (value: boolean) => {
            ready = value;
        },
        loseLease: () => {
            owned = false;
        },
        cancel: () => {
            cancelRequested = true;
        },
        counts: () => ({ initialized, pruned, claims }),
    };
}

test("migration readiness gates initialization and claims; retention runs independently", async () => {
    const f = fixture(async () => ({ status: "completed" }), { ready: false });
    await f.runtime.tick();
    assert.deepEqual(f.counts(), { initialized: 0, pruned: 0, claims: 0 });
    f.setReady(true);
    await f.runtime.tick();
    await f.runtime.close();
    assert.equal(f.counts().initialized, 1);
    assert.equal(f.counts().pruned, 1);
});

test("timeout aborts but retains group ownership until ignored-abort work settles", async () => {
    const held = deferred<JobResult>();
    let signal: AbortSignal | undefined;
    let calls = 0;
    const f = fixture(
        async (context) => {
            calls++;
            signal = context.signal;

            return held.promise;
        },
        { timeoutMs: 10 },
    );
    await f.runtime.tick();
    await delay(30);
    assert.equal(signal?.aborted, true);
    await f.runtime.tick();
    assert.equal(calls, 1);
    assert.equal(f.completed.length, 0);
    held.resolve({ status: "completed" });
    await f.runtime.close();
    assert.equal(f.completed[0]?.status, "timed_out");
});

test("persisted cancellation and lease loss abort runners with honest outcomes", async (t) => {
    for (const reason of ["cancel", "lease"] as const)
        await t.test(reason, async () => {
            const started = deferred<AbortSignal>();
            const f = fixture(async ({ signal }) => {
                started.resolve(signal);
                await new Promise<void>((resolve) =>
                    signal.addEventListener("abort", () => resolve(), {
                        once: true,
                    }),
                );

                return { status: "completed" };
            });
            await f.runtime.tick();
            const signal = await started.promise;
            if (reason === "cancel") f.cancel();
            else f.loseLease();
            await delay(30);
            assert.equal(signal.aborted, true);
            await f.runtime.close();
            assert.equal(
                f.completed[0]?.status,
                reason === "cancel" ? "cancelled" : "interrupted",
            );
        });
});

test("shutdown drains underlying work and prevents new claims", async () => {
    const held = deferred<JobResult>();
    let signal: AbortSignal | undefined;
    const f = fixture(async (context) => {
        signal = context.signal;

        return held.promise;
    });
    await f.runtime.tick();
    let closed = false;
    const closing = f.runtime.close().then(() => {
        closed = true;
    });
    await delay(10);
    assert.equal(closed, false);
    assert.equal(signal?.aborted, true);
    const before = f.counts().claims;
    await f.runtime.tick();
    assert.equal(f.counts().claims, before);
    held.resolve({ status: "completed" });
    await closing;
    assert.equal(f.completed[0]?.status, "interrupted");
});

test("a claim completing during shutdown is released without invoking the runner", async () => {
    const selected = deferred<void>();
    const claim = deferred<JobClaim | null>();
    let invoked = false;
    let completed: JobCompletion | undefined;
    const store: JobStore = {
        initialize: async () => {},
        dispatch: async () => {},
        prune: async () => {},
        claim: async () => {
            selected.resolve();

            return claim.promise;
        },
        renew: async () => ({ owned: true, cancelRequested: false }),
        finish: async (_claim, result) => {
            completed = result;

            return true;
        },
    };
    const runtime = createJobRuntime({
        store,
        isReady: () => true,
        definitions: [
            {
                id: "fixture",
                group: "fixture",
                label: "Fixture",
                description: "Fixture",
                schedule: "* * * * *",
                timezone: "UTC",
                timeoutMs: 1000,
                run: async () => {
                    invoked = true;

                    return { status: "completed" };
                },
            },
        ],
    });
    const ticking = runtime.tick();
    await selected.promise;
    const closing = runtime.close();
    claim.resolve({
        id: "1",
        jobId: "fixture",
        group: "fixture",
        token: randomUUID(),
    });
    await Promise.all([ticking, closing]);
    assert.equal(invoked, false);
    assert.equal(completed?.status, "interrupted");
});

test("resolved partial failures and provider exceptions never become successful secret-bearing history", async () => {
    const f = fixture(
        async () =>
            ({
                status: "completed",
                counts: {
                    failed: 2,
                    succeeded: 1,
                    processed: Number.POSITIVE_INFINITY,
                    secret: "private",
                },
            }) as JobResult,
    );
    await f.runtime.tick();
    await f.runtime.close();
    // A synchronous runner resolves before the scheduler returns from the tick.
    const result = f.completed.find((item) => item.status === "partial");
    assert.ok(result);
    assert.deepEqual(result.counts, { succeeded: 1, failed: 2 });
    const g = fixture(async () => {
        throw new Error("secret-token https://private.invalid");
    });
    await g.runtime.tick();
    await g.runtime.close();
    assert.equal(g.completed[0]?.errorCode, "work_failed");
    assert.equal(JSON.stringify(g.completed).includes("secret-token"), false);
});

test("runner failures retain causes and run identity without changing safe persisted results", async () => {
    const reports: { event: string; jobId?: string; details?: LogDetails }[] =
        [];
    const failure = new Error("Snapshot write failed", {
        cause: Object.assign(new Error("disk capacity reached"), {
            code: "ENOSPC",
        }),
    });
    const f = fixture(
        async () => {
            throw failure;
        },
        {
            report: (event, jobId, details) => {
                reports.push({ event, jobId, details });
            },
        },
    );
    await f.runtime.tick();
    await f.runtime.close();
    const report = reports.find((item) => item.event === "job_failed");
    assert.ok(report);
    assert.equal(report.jobId, "fixture");
    assert.deepEqual(report.details?.context, {
        jobId: "fixture",
        runId: "1",
        group: "shared",
        stage: "run",
    });
    assert.equal(report.details?.error?.message, failure.message);
    assert.equal(typeof report.details?.error?.cause, "object");
    assert.equal(f.completed[0]?.errorCode, "work_failed");
});

test("scheduler storage failures identify the failing stage and retry interval", async () => {
    const reports: LogDetails[] = [];
    const runtime = createJobRuntime({
        store: {
            initialize: async () => {},
            prune: async () => {},
            dispatch: async () => {
                throw Object.assign(new Error("dispatch unavailable"), {
                    code: "ECONNREFUSED",
                });
            },
            claim: async () => null,
            renew: async () => ({ owned: true, cancelRequested: false }),
            finish: async () => true,
        },
        definitions: [],
        isReady: () => true,
        pollMs: 1234,
        report: (_event, _jobId, details) => {
            if (details) reports.push(details);
        },
    });
    await runtime.tick();
    await runtime.close();
    assert.equal(reports[0]?.error?.code, "ECONNREFUSED");
    assert.equal(reports[0]?.context?.stage, "dispatch");
    assert.equal(reports[0]?.context?.retryAfterMs, 1234);
});
