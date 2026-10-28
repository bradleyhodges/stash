import assert from "node:assert/strict";
import { test } from "node:test";

import { ProError } from "../../src/services/pro/errors.js";
import { createProJobs } from "../../src/services/pro/jobs.js";
import { createMetadataProvider } from "../../src/services/pro/metadata.js";

test("Pro jobs run hourly checks and minute heartbeats with cancellation and safe outcomes", async () => {
    const seen: AbortSignal[] = [];
    let error: ProError | undefined;
    const jobs = createProJobs({
        refreshEntitlement: async (signal) => {
            assert.ok(signal);
            seen.push(signal);
            if (error) throw error;
        },
        heartbeat: async (signal) => {
            assert.ok(signal);
            seen.push(signal);
        },
    });
    assert.deepEqual(
        jobs.map((job) => job.schedule),
        ["0 * * * *", "* * * * *"],
    );
    const signal = new AbortController().signal;
    const [entitlements, heartbeat] = jobs;
    assert.ok(entitlements && heartbeat);
    assert.equal(
        (await entitlements.run({ signal, runId: "test" })).status,
        "completed",
    );
    assert.equal(
        (await heartbeat.run({ signal, runId: "test" })).status,
        "completed",
    );
    assert.deepEqual(seen, [signal, signal]);
    for (const [code, status] of [
        ["not_activated", "skipped"],
        ["busy", "busy"],
        ["service_unavailable", "deferred"],
        ["license_revoked", "failed"],
    ] as const) {
        error = new ProError(code);
        assert.equal(
            (await entitlements.run({ signal, runId: "test" })).status,
            status,
        );
    }
});

test("runtime metadata uses real OS values and explicit source and database evidence", async () => {
    let seen: AbortSignal | undefined;
    const signal = new AbortController().signal;
    const metadata = await createMetadataProvider({
        sourceVersion: "2.1.0",
        sourceCommit: "abcdef",
        isDocker: true,
        postgresVersion: async (value) => {
            seen = value;

            return "18.0";
        },
    })(signal);
    assert.equal(metadata.os, process.platform);
    assert.ok(metadata.osVersion.length > 0);
    assert.equal(metadata.sourceCommit, "abcdef");
    assert.equal(metadata.postgresVersion, "18.0");
    assert.equal(seen, signal);
    assert.equal(Object.keys(metadata).length, 6);
});
