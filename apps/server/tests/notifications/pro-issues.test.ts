import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { createProIssueReporter } from "../../src/services/notifications/pro-issues.js";
import { createProService } from "../../src/services/pro/service.js";
import type { ProIssue } from "../../src/services/pro/state.js";
import { proFixtureKey } from "../pro/state-fixture.js";

const issue: ProIssue = {
    code: "license_revoked",
    retryable: false,
    since: "2026-10-30T00:00:00Z",
};

test("Pro issue reports use stable episode keys and fixed categories only", async () => {
    const notices: unknown[] = [];
    const report = createProIssueReporter({
        enqueue: async (notice) => {
            notices.push(notice);
        },
    });
    const signal = new AbortController().signal;

    await report(issue, signal);
    await report({ ...issue }, signal);
    await report({ ...issue, since: "2026-10-31T00:00:00Z" }, signal);
    await report(
        { ...issue, code: "request_timeout", retryable: true },
        signal,
    );

    assert.deepEqual(notices[0], notices[1]);
    assert.notDeepEqual(notices[1], notices[2]);
    const timestamp = new Date(issue.since).toISOString();
    assert.deepEqual(notices[0], {
        key: createHash("sha512")
            .update(`stash-pro-issue:v2\0${issue.code}\0${timestamp}`)
            .digest("hex"),
        legacyKey: createHash("sha256")
            .update(`stash-pro-issue:v1\0${issue.code}\0${timestamp}`)
            .digest("hex"),
        kind: "licensing",
    });
    assert.match(JSON.stringify(notices[0]), /licensing/);
    assert.match(JSON.stringify(notices[3]), /connectivity/);
    assert.doesNotMatch(
        JSON.stringify(notices),
        /license_revoked|2026-10|fingerprint|credential/,
    );
});

test("enqueue failures remain retryable and never expose database or provider text", async () => {
    let attempts = 0;
    const report = createProIssueReporter({
        enqueue: async () => {
            if (++attempts === 1)
                throw new Error("postgres://secret:password@private");
        },
    });
    await assert.rejects(report(issue, new AbortController().signal), {
        message: "pro_issue_notification_unavailable",
    });
    await report(issue, new AbortController().signal);
    assert.equal(attempts, 2);
});

test("cancelled or malformed reports never enqueue or expose untrusted values", async () => {
    let calls = 0;
    const report = createProIssueReporter({
        enqueue: async () => {
            calls++;
        },
    });
    await assert.rejects(report(issue, AbortSignal.abort()));
    await assert.rejects(
        report(
            { ...issue, code: "secret-value" } as unknown as ProIssue,
            new AbortController().signal,
        ),
        {
            message: "pro_issue_notification_unavailable",
        },
    );
    assert.equal(calls, 0);
});

test("restart retries the same durable report while retaining confirmed entitlements", async (t) => {
    const dataDirectory = await mkdtemp(join(tmpdir(), "stash-pro-notice-"));
    t.after(() => rm(dataDirectory, { recursive: true, force: true }));
    const notices: unknown[] = [];
    let healthy = true;
    const options = {
        dataDirectory,
        encryptionKey: proFixtureKey,
        metadata: async () => ({
            isDocker: true,
            os: "linux",
            osVersion: "6.1",
            sourceVersion: "1.0",
            sourceCommit: "abc123",
            postgresVersion: "18",
        }),
        fetch: async () =>
            healthy
                ? Response.json({
                      apiVersion: "1",
                      instanceId: "instance_0123456789",
                      entitlement: {
                          status: "active",
                          subscriptionStatus: "active",
                          features: [
                              "market_data",
                              "remote_backups",
                              "uptime_monitoring",
                          ],
                          checkedAt: "2026-10-30T00:00:00Z",
                      },
                  })
                : Response.json(
                      {
                          apiVersion: "1",
                          requestId: "fixture",
                          error: {
                              code: "license_revoked",
                              message: "secret upstream text",
                              retryable: false,
                          },
                      },
                      { status: 403 },
                  ),
        reportIssue: createProIssueReporter({
            enqueue: async (notice) => {
                notices.push(notice);
                if (notices.length === 1)
                    throw new Error("database unavailable");
            },
        }),
    };
    const first = createProService(options);
    await first.activate("abcde-fghij-klmno-pqrst-uvwxy");
    healthy = false;
    await assert.rejects(first.refreshEntitlement());
    assert.deepEqual((await first.getStatus()).features, [
        "market_data",
        "remote_backups",
        "uptime_monitoring",
    ]);
    await first.close();

    const restarted = createProService(options);
    t.after(() => restarted.close());
    await assert.rejects(restarted.refreshEntitlement());
    await assert.rejects(restarted.refreshEntitlement());
    assert.equal(notices.length, 2);
    assert.deepEqual(notices[0], notices[1]);
    assert.deepEqual((await restarted.getStatus()).features, [
        "market_data",
        "remote_backups",
        "uptime_monitoring",
    ]);
    healthy = true;
    assert.equal((await restarted.refreshEntitlement()).state, "active");
    assert.equal(
        notices.length,
        2,
        "Recovery does not send an unsolicited extra alert",
    );
});
