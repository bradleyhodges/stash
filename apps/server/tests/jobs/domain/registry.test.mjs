import assert from "node:assert/strict";
import { test } from "node:test";

import { createDomainJobs } from "../../../src/jobs/domain.ts";
import { enrich } from "../../../src/jobs/merchants/worker.ts";

function harness(overrides = {}) {
    const calls = [];
    const runners = Object.fromEntries(
        [
            "redbark",
            "merchants",
            "metals",
            "wealth",
            "stripe",
            "notifications",
        ].map((id) => [
            id,
            async (...args) => {
                calls.push({ id, args });

                return { status: "complete" };
            },
        ]),
    );
    const reports = [];
    const jobs = createDomainJobs({
        ...runners,
        report: (id) => reports.push(id),
        ...overrides,
    });
    const context = {
        runId: "run-fixture",
        signal: new AbortController().signal,
    };

    return {
        calls,
        reports,
        jobs,
        context,
        run: (id) => jobs.find((job) => job.id === id).run(context),
    };
}

test("registry preserves the seven schedules, budgets and shared Redbark concurrency group", () => {
    const { jobs } = harness();
    assert.deepEqual(
        jobs.map(({ id, schedule, timeoutMs, timezone }) => [
            id,
            schedule,
            timeoutMs,
            timezone,
        ]),
        [
            ["redbark-snapshot", "0 * * * *", 240000, "UTC"],
            ["redbark-drain", "*/5 * * * *", 240000, "UTC"],
            ["merchants", "2-59/5 * * * *", 240000, "UTC"],
            ["metals", "5 0 * * *", 45000, "UTC"],
            ["wealth", "15 * * * *", 45000, "UTC"],
            ["stripe", "*/5 * * * *", 45000, "UTC"],
            ["notifications", "*/5 * * * *", 45000, "UTC"],
        ],
    );
    assert.equal(jobs[0].group, jobs[1].group);
    assert.equal(new Set(jobs.map((job) => job.group)).size, 6);
});

test("snapshot and drain preserve enqueue mode and cancellation context", async () => {
    const h = harness();
    await h.run("redbark-snapshot");
    await h.run("redbark-drain");
    assert.deepEqual(h.calls, [
        { id: "redbark", args: [true, h.context] },
        { id: "redbark", args: [false, h.context] },
    ]);
});

test("domain failures are partial or failed even when the original promise resolves", async () => {
    const h = harness({
        redbark: async () => ({
            status: "succeeded",
            pages: 4,
            failures: 2,
            account: "private",
        }),
        wealth: async () => ({ status: "complete", captured: 3, failed: 1 }),
        stripe: async () => ({
            status: "complete",
            connections: 1,
            updated: 0,
            failed: 1,
        }),
        notifications: async () => ({ processed: 3, accepted: 2, failed: 1 }),
    });
    assert.deepEqual(await h.run("redbark-drain"), {
        status: "partial",
        counts: { processed: 4, succeeded: 4, failed: 2 },
        errorCode: "work_failed",
    });
    assert.deepEqual(await h.run("wealth"), {
        status: "partial",
        counts: { succeeded: 3, failed: 1 },
        errorCode: "work_failed",
    });
    assert.equal((await h.run("stripe")).status, "failed");
    assert.deepEqual(await h.run("notifications"), {
        status: "partial",
        counts: { processed: 3, failed: 1, sent: 2 },
        errorCode: "work_failed",
    });
});

test("busy, deferred, skipped and scope-limited work retain honest outcomes", async () => {
    for (const [raw, expected] of [
        [{ status: "busy" }, "busy"],
        [{ status: "pending", pages: 2 }, "deferred"],
        [{ status: "complete", skippedReason: "not_configured" }, "skipped"],
        [{ status: "partial", skipped: 2 }, "partial"],
    ]) {
        assert.equal(
            (
                await harness({ redbark: async () => raw }).run(
                    "redbark-snapshot",
                )
            ).status,
            expected,
        );
    }
    assert.equal(
        (
            await harness({
                merchants: async () => ({
                    status: "completed",
                    rulesRemaining: true,
                }),
            }).run("merchants")
        ).status,
        "deferred",
    );
});

test("catalogue matches count as successful work when paid enrichment partially fails", async () => {
    const h = harness({
        merchants: async () => ({
            status: "failed",
            rulesProcessed: 5,
            rulesMatched: 3,
            processed: 0,
            failed: 1,
        }),
    });
    assert.deepEqual(await h.run("merchants"), {
        status: "partial",
        counts: { processed: 5, succeeded: 3, failed: 1 },
        errorCode: "work_failed",
    });
});

test("merchant fallback limits never count a deferred stage as successful", async () => {
    const candidates = Array.from({ length: 4 }, (_, index) => ({
        id: `merchant-${index}`,
        stage: "fallback",
        country: "AU",
        identity: null,
    }));
    let requests = 0;
    let raw;
    const h = harness({
        merchants: async ({ signal }) => {
            raw = await enrich(
                {
                    async call(action) {
                        if (action === "match_rules")
                            return {
                                processed: 2,
                                matched: 1,
                                ambiguous: 0,
                                remaining: false,
                            };
                        if (action === "claim")
                            return candidates.shift() ?? null;
                        if (action === "cooldowns") return [];

                        return true;
                    },
                },
                {
                    canFallback: true,
                    fallback: async () => {
                        requests++;

                        return null;
                    },
                },
                signal,
                4,
                1,
            );

            return raw;
        },
    });
    const outcome = await h.run("merchants");
    assert.equal(requests, 3);
    assert.equal(raw.processed, 4);
    assert.equal(raw.deferred, 1);
    assert.equal(outcome.status, "deferred");
    assert.equal(outcome.counts.processed, 6);
    assert.equal(outcome.counts.succeeded, 4);
});

test("provider details never escape as persisted results", async () => {
    const h = harness({
        metals: async () => {
            throw new Error("secret provider payload");
        },
    });
    assert.deepEqual(await h.run("metals"), {
        status: "failed",
        errorCode: "work_failed",
    });
    assert.deepEqual(h.reports, ["metals"]);
    const invalid = harness({
        wealth: async () => ({
            captured: -1,
            failed: Infinity,
            status: "complete",
            message: "private",
        }),
    });
    assert.deepEqual(await invalid.run("wealth"), {
        status: "completed",
        counts: {},
    });
});

test("administrator reports retain domain causes and job run context", async () => {
    const error = new Error("Snapshot query failed", {
        cause: Object.assign(new Error("deadlock detected"), { code: "40P01" }),
    });
    const reports = [];
    const h = harness({
        wealth: async () => {
            throw error;
        },
        report: (id, cause, context) => reports.push({ id, cause, context }),
    });
    assert.deepEqual(await h.run("wealth"), {
        status: "failed",
        errorCode: "work_failed",
    });
    assert.equal(reports[0].cause, error);
    assert.equal(reports[0].context.runId, h.context.runId);
    assert.equal(reports[0].context.stage, "run");
});

test("pre-cancelled jobs never invoke a domain runner", async () => {
    const h = harness();
    await assert.rejects(
        h.jobs[0].run({ ...h.context, signal: AbortSignal.abort() }),
        { name: "AbortError" },
    );
    assert.deepEqual(h.calls, []);
});
