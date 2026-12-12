import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { readApplicationLogs } from "@repo/observability/log-reader";
import { coreApplicationLogger } from "@repo/observability/server";

import { readConfig } from "../src/config.js";
import { createDomainJobs } from "../src/jobs/domain.js";
import { jobRoutes } from "../src/jobs/routes.js";
import { buildServer } from "../src/server.js";

test("core request and domain errors reach Settings with causes while responses and credentials remain private", async () => {
    const directory = await mkdtemp(join(tmpdir(), "stash-core-reporting-"));
    const originalDirectory = process.env.STASH_LOG_DIR;
    const originalFile = process.env.STASH_LOG_FILE;
    process.env.STASH_LOG_DIR = directory;
    process.env.STASH_LOG_FILE = "true";
    const databaseError = Object.assign(
        new Error(
            "deadlock detected: postgres://admin:database-secret@localhost/stash",
        ),
        {
            code: "40P01",
            detail: "Process 101 waits for transaction 202",
            table: "internal_job_run",
        },
    );
    const app = await buildServer({
        config: readConfig({}),
        logger: false,
        dependencies: {
            probe: async () => {},
            migrate: async () => {},
            hasAdministrator: async () => true,
            close: async () => {},
        },
        admin: {
            authorize: async () => {},
            routes: async (scope) => {
                await scope.register(
                    jobRoutes(
                        {
                            read: async () => {
                                throw new Error("Job history query failed", {
                                    cause: databaseError,
                                });
                            },
                            command: async () =>
                                assert.fail("No command was sent"),
                        },
                        () => "admin",
                    ),
                );
                scope.get("/fail", async () => {
                    throw databaseError;
                });
            },
        },
    });
    try {
        app.lifecycle.start();
        await app.lifecycle.waitForAttempt();
        const policy = await app.server.inject("/_core/diagnostics");
        assert.equal(policy.statusCode, 200);
        assert.equal(policy.headers["cache-control"], "no-store");
        assert.equal(policy.json(), null);

        const response = await app.server.inject({
            url: "/_core/admin/jobs",
            headers: { authorization: "Bearer header-secret" },
        });
        assert.equal(response.statusCode, 503);
        assert.doesNotMatch(
            response.body,
            /deadlock|database-secret|query failed/,
        );
        assert.equal(
            (await app.server.inject("/_core/admin/fail?token=second-secret"))
                .statusCode,
            500,
        );
        const job = createDomainJobs({
            wealth: async () => {
                throw databaseError;
            },
        }).find((item) => item.id === "wealth");
        assert.ok(job);
        await job.run({
            signal: new AbortController().signal,
            runId: "run-123",
        });
        const configuration = {
            directory,
            fileEnabled: true,
            maxBytes: 65536,
            maxFiles: 3,
            level: "info" as const,
        };
        let page = await readApplicationLogs(
            null,
            new AbortController().signal,
            configuration,
        );
        for (
            let attempt = 0;
            page.entries.length < 3 && attempt < 50;
            attempt++
        ) {
            await delay(10);
            page = await readApplicationLogs(
                null,
                new AbortController().signal,
                configuration,
            );
        }
        const request = page.entries.find(
            (entry) => entry.details.operation === "jobs_request",
        );
        assert.ok(request);
        assert.equal(request.details.route, "/_core/admin/jobs");
        assert.equal(typeof request.details.context?.requestId, "string");
        assert.equal(
            request.details.error?.message,
            "Job history query failed",
        );
        assert.equal(typeof request.details.error?.cause, "object");
        const domain = page.entries.find(
            (entry) => entry.event === "jobs.failed",
        );
        assert.equal(domain?.details.context?.runId, "run-123");
        assert.equal(domain?.details.error?.code, "40P01");
        assert.equal(
            domain?.details.error?.message,
            "Database operation failed",
        );
        assert.equal(domain?.details.error?.detail, undefined);
        assert.ok(
            page.entries.some(
                (entry) => entry.details.operation === "core_request",
            ),
        );
        assert.doesNotMatch(
            JSON.stringify(page),
            /database-secret|query-secret|header-secret|second-secret|Process 101/,
        );
    } finally {
        await app.server.close();
        coreApplicationLogger().logger.close();
        if (originalDirectory === undefined) delete process.env.STASH_LOG_DIR;
        else process.env.STASH_LOG_DIR = originalDirectory;
        if (originalFile === undefined) delete process.env.STASH_LOG_FILE;
        else process.env.STASH_LOG_FILE = originalFile;
        await rm(directory, {
            recursive: true,
            force: true,
            maxRetries: 5,
            retryDelay: 50,
        });
    }
});
