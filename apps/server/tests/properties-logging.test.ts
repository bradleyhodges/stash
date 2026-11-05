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
                    throw new DomainError(
                        "Private address and internal SQL must not be logged",
                        409,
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
        assert.deepEqual(page.entries[0]?.details.context, {
            stage: "response",
            upstreamStatus: 503,
            upstreamRequestId: "12345678-1234-4234-8234-123456789abc",
        });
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
        await createPropertyRunner(
            {
                getStatus: async () => ({ features: ["market_data"] }),
                propertyValue: async () => {
                    throw new ProError("data_unavailable");
                },
            },
            {
                store: {
                    claimPropertyValuations: async () => {
                        if (claimed) return [];
                        claimed = true;
                        return [
                            {
                                id: "private-property",
                                userId: "private-owner",
                                addressId: "private-address",
                                currency: "AUD",
                                token: "private-token",
                                revision: 1,
                            },
                        ];
                    },
                    completePropertyValuation: async () => "updated",
                    failPropertyValuation: async () => {},
                },
            },
        )({ signal });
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
            "warn",
        );
        assert.doesNotMatch(
            JSON.stringify(later),
            /Private|private-owner|private-address|private-token|internal SQL/,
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
