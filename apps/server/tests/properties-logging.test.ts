import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { DomainError } from "@repo/database/query";
import { readApplicationLogs } from "@repo/observability/log-reader";
import { coreApplicationLogger } from "@repo/observability/server";
import Fastify from "fastify";

import { createPropertyRunner } from "../src/jobs/properties/adapter.js";
import { createProClient } from "../src/services/pro/client.js";
import { ProError } from "../src/services/pro/errors.js";
import { propertyRoutes } from "../src/services/properties/routes.js";

/** Verify the real property failure path through the persistent file transport and Settings reader. */
test("property search, save and scheduled failures reach Application logs without personal data or cancellation noise", async () => {
    const directory = await mkdtemp(join(tmpdir(), "stash-property-logs-"));
    const originalDirectory = process.env.STASH_LOG_DIR;
    const originalFile = process.env.STASH_LOG_FILE;
    process.env.STASH_LOG_DIR = directory;
    process.env.STASH_LOG_FILE = "true";
    const signal = new AbortController().signal;
    const configuration = {
        directory,
        fileEnabled: true,
        maxBytes: 65536,
        maxFiles: 3,
        level: "info" as const,
    };
    let searchError: Error = Object.assign(
        new ProError("service_unavailable", 30000, {
            stage: "response",
            status: 503,
            requestId: "12345678-1234-4234-8234-123456789abc",
        }),
        { message: "52 Private Home Road token=secret-do-not-log" },
    );
    const app = Fastify();
    await app.register(
        propertyRoutes(
            {
                propertySearch: async () => {
                    throw searchError;
                },
                refreshEntitlement: async () => {
                    throw new ProError("invalid_license");
                },
            },
            {
                actor: () => "private-owner-do-not-log",
                write: async () => {
                    throw Object.assign(
                        new DomainError(
                            "The property could not be saved because its transaction was rejected",
                            409,
                        ),
                        {
                            cause: Object.assign(
                                new Error(
                                    "deadlock detected; connection postgres://admin:database-secret@localhost/stash",
                                ),
                                {
                                    code: "40P01",
                                    detail: "Process 101 waits for transaction 202",
                                    table: "property",
                                },
                            ),
                        },
                    );
                },
            },
        ),
    );
    try {
        const failed = await app.inject(
            "/properties/search?query=52%20Private%20Home%20Road",
        );
        assert.equal(failed.statusCode, 503);
        let page = await readApplicationLogs(null, signal, configuration);
        for (let attempt = 0; !page.entries.length && attempt < 30; attempt++) {
            await delay(10);
            page = await readApplicationLogs(null, signal, configuration);
        }
        assert.equal(
            page.entries.length,
            1,
            "Search failure must be visible in the Settings log reader",
        );
        assert.equal(page.entries[0]?.event, "property.failed");
        assert.equal(page.entries[0]?.details.operation, "search");
        assert.equal(page.entries[0]?.details.code, "service_unavailable");
        assert.equal(page.entries[0]?.details.status, 503);
        assert.equal(page.entries[0]?.details.context?.stage, "response");
        assert.equal(page.entries[0]?.details.context?.upstreamStatus, 503);
        assert.equal(
            page.entries[0]?.details.context?.upstreamRequestId,
            "12345678-1234-4234-8234-123456789abc",
        );
        assert.match(
            String(page.entries[0]?.details.context?.summary),
            /without supplying a cause/,
        );
        assert.match(
            String(page.entries[0]?.details.context?.action),
            /upstreamRequestId/,
        );
        assert.doesNotMatch(
            JSON.stringify(page),
            /Private|private-owner|token=secret|internal SQL/,
        );

        searchError = new ProError("cancelled");
        await app.inject("/properties/search?query=52%20Private%20Home%20Road");
        await delay(20);
        assert.equal(
            (await readApplicationLogs(page.cursor, signal, configuration))
                .entries.length,
            0,
            "Typing cancellation must not generate failures",
        );

        assert.equal(
            (
                await app.inject({
                    method: "POST",
                    url: "/properties/command",
                    payload: {
                        requestId: "00000000-0000-4000-8000-000000000001",
                        action: "asset.create",
                        finance: { mode: "outright" },
                        asset: {
                            kind: "property",
                            name: "Private home",
                            currency: "AUD",
                            purchaseValue: 1,
                            currentValue: 1,
                            valuationDate: null,
                            isPrimaryResidence: true,
                        },
                    },
                })
            ).statusCode,
            409,
        );

        let claimed = false;
        let rateLimited = false;
        let superseded = false;
        const auth = {
            credential: "a".repeat(64),
            fingerprint: "b".repeat(64),
            fingerprintVersion: 1 as const,
        };
        const hosted = createProClient({
            fetch: async () =>
                Response.json(
                    {
                        apiVersion: "1",
                        requestId: "12345678-1234-4234-8234-123456789abc",
                        error: {
                            code: rateLimited
                                ? "rate_limited"
                                : "service_unavailable",
                            message:
                                "Private provider HTML and credential must not be retained",
                            retryable: true,
                        },
                    },
                    {
                        status: rateLimited ? 429 : 503,
                        headers: {
                            "X-Request-ID":
                                "12345678-1234-4234-8234-123456789abc",
                            "X-Stash-Failure-Operation": "property_value",
                            "X-Stash-Failure-Stage": "provider_navigation",
                            "X-Stash-Failure-Reason": rateLimited
                                ? "provider_rate_limited"
                                : "provider_blocked",
                            "X-Stash-Provider-Status": rateLimited
                                ? "429"
                                : "403",
                            ...(rateLimited ? { "Retry-After": "7200" } : {}),
                        },
                    },
                ),
        });
        const runner = createPropertyRunner(
            {
                getStatus: async () => ({ features: ["market_data"] }),
                propertyValue: (addressId, signal) =>
                    hosted.propertyValue(auth, addressId, signal),
            },
            {
                now: () => new Date("2026-11-05T01:00:00Z"),
                store: {
                    claimPropertyValuations: async () => {
                        if (claimed) return [];
                        claimed = true;
                        return [
                            {
                                id: "property-123",
                                userId: "private-owner",
                                addressId: "private-address",
                                currency: "AUD",
                                token: "private-token",
                                revision: 1,
                                previousRateLimitMs: 0,
                            },
                        ];
                    },
                    completePropertyValuation: async () => "updated",
                    failPropertyValuation: async (_claim, code, options) => {
                        assert.equal(
                            code,
                            rateLimited
                                ? "provider_rate_limited"
                                : "service_unavailable",
                        );
                        assert.equal(
                            options.retryAfterMs,
                            rateLimited ? 7200000 : 3600000,
                        );
                        return {
                            retryAt: new Date(
                                options.now.getTime() + options.retryAfterMs,
                            ),
                            propertyRetryScheduled: !superseded,
                        };
                    },
                },
            },
        );
        await runner({ signal });
        let later = await readApplicationLogs(
            page.cursor,
            signal,
            configuration,
        );
        for (
            let attempt = 0;
            later.entries.length < 2 && attempt < 30;
            attempt++
        ) {
            await delay(10);
            later = await readApplicationLogs(
                page.cursor,
                signal,
                configuration,
            );
        }
        assert.deepEqual(
            later.entries.map((entry) => entry.details.operation).sort(),
            ["monthly", "save"],
        );
        assert.equal(
            later.entries.find((entry) => entry.details.operation === "monthly")
                ?.level,
            "error",
        );
        const monthly = later.entries.find(
            (entry) => entry.details.operation === "monthly",
        );
        assert.equal(
            monthly?.details.context?.providerReason,
            "provider_blocked",
        );
        assert.equal(
            monthly?.details.context?.providerStage,
            "provider_navigation",
        );
        assert.equal(monthly?.details.context?.providerStatus, 403);
        assert.equal(monthly?.details.context?.upstreamStatus, 503);
        assert.equal(monthly?.details.context?.propertyId, "property-123");
        assert.equal(
            monthly?.details.context?.retryAt,
            "2026-11-05T02:00:00.000Z",
        );
        assert.equal(monthly?.details.context?.retryScheduled, true);
        assert.match(
            String(monthly?.details.context?.summary),
            /Realestate.com.au refused automated access \(HTTP 403\)/,
        );
        assert.match(
            String(monthly?.details.context?.consequence),
            /previous property value is kept/,
        );
        assert.match(
            String(monthly?.details.context?.action),
            /2026-11-05T02:00:00.000Z/,
        );
        const save = later.entries.find(
            (entry) => entry.details.operation === "save",
        );
        assert.match(
            save?.details.error?.message ?? "",
            /transaction was rejected/,
        );
        assert.ok(
            save?.details.error?.stack?.includes("properties-logging.test.ts"),
        );
        assert.equal(typeof save?.details.error?.cause, "object");
        if (typeof save?.details.error?.cause === "object") {
            assert.equal(save.details.error.cause.code, "40P01");
            assert.equal(
                save.details.error.cause.message,
                "Database operation failed",
            );
            assert.equal(save.details.error.cause.detail, undefined);
        }
        assert.doesNotMatch(
            JSON.stringify(later),
            /Private|private-owner|private-address|private-token|database-secret|deadlock detected|Process 101/,
        );

        // Provider throttling is distinct from subscription rejection and honors the hosted cooldown.
        rateLimited = true;
        claimed = false;
        await runner({ signal });
        let limitedPage = await readApplicationLogs(
            later.cursor,
            signal,
            configuration,
        );
        for (
            let attempt = 0;
            !limitedPage.entries.length && attempt < 30;
            attempt++
        ) {
            await delay(10);
            limitedPage = await readApplicationLogs(
                later.cursor,
                signal,
                configuration,
            );
        }
        assert.equal(limitedPage.entries.length, 1);
        const limited = limitedPage.entries[0];
        assert.equal(limited?.level, "warn");
        assert.equal(limited?.details.code, "rate_limited");
        assert.equal(limited?.details.status, 429);
        assert.equal(
            limited?.details.context?.providerReason,
            "provider_rate_limited",
        );
        assert.equal(limited?.details.context?.providerStatus, 429);
        assert.equal(
            limited?.details.context?.retryAt,
            "2026-11-05T03:00:00.000Z",
        );
        assert.match(
            String(limited?.details.context?.summary),
            /Realestate.com.au limited the request rate \(HTTP 429\)/,
        );
        assert.match(
            String(limited?.details.context?.action),
            /Realestate.com.au's rate limit cooldown/,
        );
        assert.match(
            String(limited?.details.context?.action),
            /2026-11-05T03:00:00.000Z/,
        );
        assert.doesNotMatch(
            String(limited?.details.context?.summary),
            /Stash Pro limited|subscription|activation/,
        );

        // A lease superseded during the request retains the shared cooldown without promising this property a retry.
        claimed = false;
        superseded = true;
        await runner({ signal });
        let stale = await readApplicationLogs(
            limitedPage.cursor,
            signal,
            configuration,
        );
        for (
            let attempt = 0;
            !stale.entries.length && attempt < 30;
            attempt++
        ) {
            await delay(10);
            stale = await readApplicationLogs(
                limitedPage.cursor,
                signal,
                configuration,
            );
        }
        const staleContext = stale.entries[0]?.details.context;
        assert.equal(staleContext?.retryScheduled, false);
        assert.equal(staleContext?.superseded, true);
        assert.match(
            String(staleContext?.action),
            /Other property checks may resume from 2026-11-05T03:00:00.000Z/,
        );
    } finally {
        await app.close();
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
