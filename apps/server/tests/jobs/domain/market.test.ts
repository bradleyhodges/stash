import assert from "node:assert/strict";
import { test } from "node:test";
import type { LogDetails } from "@repo/observability/log-record";
import { createDomainJobs } from "../../../src/jobs/domain.js";
import {
    createMarketRunners,
    shouldUseProMarket,
} from "../../../src/jobs/market/adapter.js";
import { ProError } from "../../../src/services/pro/errors.js";

const active = { features: ["market_data"] };
const signal = () => new AbortController().signal;

test("confirmed Pro features survive outages and explicit manual environment choices win", () => {
    assert.equal(shouldUseProMarket("metal", active, {}), true);
    assert.equal(shouldUseProMarket("crypto", active, {}), true);
    assert.equal(shouldUseProMarket("metal", { features: [] }, {}), false);
    for (const value of ["false", "true", ""]) {
        assert.equal(
            shouldUseProMarket("metal", active, {
                STASH_IS_GOLDAPI_API_ENABLED: value,
            }),
            false,
        );
        assert.equal(
            shouldUseProMarket("crypto", active, {
                STASH_COINMARKETCAP_API_KEY: value,
            }),
            false,
        );
    }
});

test("hourly Pro refresh preserves decimal strings and isolates failures without a paid fallback", async () => {
    const reports: LogDetails[] = [];
    const calls: string[] = [],
        saved: unknown[] = [];
    const runners = createMarketRunners(
        {
            getStatus: async () => active,
            fx: async (from, to) => ({
                apiVersion: "1",
                kind: "fx",
                base: "USD",
                from,
                to,
                rows: [],
            }),
            crypto: async (symbol) => {
                calls.push(symbol);
                if (symbol === "BTC") throw new Error("Fixture outage");

                return {
                    apiVersion: "1",
                    kind: "crypto",
                    symbol,
                    currency: "USD",
                    unit: "coin",
                    price: "1234.1234567890123456789",
                    asOf: "2026-10-28T00:00:00Z",
                };
            },
            metal: async (symbol) => ({
                apiVersion: "1",
                kind: "metal",
                symbol,
                currency: "USD",
                unit: "troy_ounce",
                price: "12.34",
                asOf: "2026-10-28T00:00:00Z",
            }),
        },
        {
            env: {},
            report: (details) => {
                reports.push(details);
            },
            now: () => new Date("2026-10-28T01:00:00Z"),
            save: async (data, options) => {
                saved.push(data);
                assert.equal(options.metals, true);
            },
            manualMetals: async () =>
                assert.fail("Pro failures never spend GoldAPI quota"),
        },
    );
    const result = await runners.market({
        signal: signal(),
        runId: "market-run",
    });
    assert.equal(result.failed, 1);
    assert.equal(result.updated, 6);
    assert.deepEqual(calls, ["BTC", "ETH"]);
    assert.equal(reports[0]?.error?.message, "Fixture outage");
    assert.equal(reports[0]?.context?.asset, "BTC");
    assert.equal(reports[0]?.context?.stage, "fetch");
    assert.equal(reports[0]?.context?.runId, "market-run");
    assert.ok(
        saved.some(
            (item) =>
                (item as { price?: string }).price ===
                "1234.1234567890123456789",
        ),
    );
    assert.equal(
        (await runners.metals({ signal: signal() })).skippedReason,
        "pro_provider",
    );
});

test("cancellation prevents persistence and later network requests", async () => {
    const controller = new AbortController();
    const runners = createMarketRunners(
        {
            getStatus: async () => active,
            fx: async (from, to) => {
                controller.abort();

                return {
                    apiVersion: "1",
                    kind: "fx",
                    base: "USD",
                    from,
                    to,
                    rows: [],
                };
            },
            crypto: async () => assert.fail("Cancelled"),
            metal: async () => assert.fail("Cancelled"),
        },
        {
            env: {},
            save: async () =>
                assert.fail("Cancelled observations cannot commit"),
        },
    );
    await assert.rejects(runners.market({ signal: controller.signal }), {
        name: "AbortError",
    });
});

test("unactivated instances keep the existing manual metal runner", async () => {
    let manual = 0;
    const runners = createMarketRunners(
        {
            getStatus: async () => ({ features: [] }),
            fx: async () => assert.fail("No Pro"),
            crypto: async () => assert.fail("No Pro"),
            metal: async () => assert.fail("No Pro"),
        },
        { env: {}, manualMetals: async () => ({ updated: ++manual }) },
    );
    assert.equal(
        (await runners.market({ signal: signal() })).skippedReason,
        "not_configured",
    );
    assert.equal((await runners.metals({ signal: signal() })).updated, 1);
});

test("a provider retry deadline defers remaining reads and subsequent manual refreshes", async () => {
    const reports: LogDetails[] = [];
    let time = Date.parse("2026-10-28T00:00:00Z");
    let calls = 0;
    const runners = createMarketRunners(
        {
            getStatus: async () => active,
            fx: async () => {
                calls++;
                throw new ProError("rate_limited", 300_000);
            },
            crypto: async () => {
                calls++;
                throw new ProError("rate_limited", 300_000);
            },
            metal: async () => {
                calls++;
                throw new ProError("rate_limited", 300_000);
            },
        },
        {
            env: {},
            now: () => new Date(time),
            report: (details) => {
                reports.push(details);
            },
        },
    );

    assert.deepEqual(await runners.market({ signal: signal() }), {
        updated: 0,
        failed: 1,
        deferred: 6,
        status: "partial",
    });
    assert.equal(calls, 1);
    assert.equal(reports[0]?.context?.retryAt, "2026-10-28T00:05:00.000Z");
    assert.equal(reports[0]?.context?.retryable, true);
    time += 60_000;
    assert.deepEqual(await runners.market({ signal: signal() }), {
        updated: 0,
        failed: 0,
        deferred: 7,
        status: "deferred",
    });
    assert.equal(
        calls,
        1,
        "An administrator refresh must honor the provider cooldown",
    );
    time += 240_000;
    await runners.market({ signal: signal() });
    assert.equal(calls, 2);
});

test("market persistence failures identify the asset and preserve database diagnostics", async () => {
    const reports: LogDetails[] = [];
    const runners = createMarketRunners(
        {
            getStatus: async () => active,
            fx: async (from, to) => ({
                apiVersion: "1",
                kind: "fx",
                base: "USD",
                from,
                to,
                rows: [],
            }),
            crypto: async () => assert.fail("Manual crypto configuration"),
            metal: async () => assert.fail("Manual metal configuration"),
        },
        {
            env: {
                STASH_IS_GOLDAPI_API_ENABLED: "false",
                STASH_IS_COINMARKETCAP_API_ENABLED: "false",
            },
            report: (details) => {
                reports.push(details);
            },
            save: async () => {
                throw Object.assign(
                    new Error("market observation constraint failed"),
                    { code: "23514", detail: "Invalid observation timestamp" },
                );
            },
        },
    );
    const result = await runners.market({
        signal: signal(),
        runId: "save-run",
    });
    assert.equal(result.failed, 1);
    assert.equal(reports[0]?.context?.stage, "save");
    assert.equal(reports[0]?.context?.asset, "FX");
    assert.equal(reports[0]?.error?.code, "23514");
    assert.equal(reports[0]?.error?.message, "Database operation failed");
    assert.equal(reports[0]?.error?.detail, undefined);
});

test("cancellation during status lookup prevents a manual provider request", async () => {
    const controller = new AbortController();
    const runners = createMarketRunners(
        {
            getStatus: async () => {
                controller.abort();
                return { features: [] };
            },
            fx: async () => assert.fail("Cancelled"),
            crypto: async () => assert.fail("Cancelled"),
            metal: async () => assert.fail("Cancelled"),
        },
        {
            env: {},
            manualMetals: async () => assert.fail("Cancelled manual provider"),
        },
    );
    await assert.rejects(runners.metals({ signal: controller.signal }), {
        name: "AbortError",
    });
});

test("failed status reads do not switch to a paid provider", async () => {
    const runners = createMarketRunners(
        {
            getStatus: async () => {
                throw new ProError("storage_unavailable");
            },
            fx: async () => assert.fail("No status"),
            crypto: async () => assert.fail("No status"),
            metal: async () => assert.fail("No status"),
        },
        { env: {}, manualMetals: async () => assert.fail("No paid fallback") },
    );
    await assert.rejects(runners.metals({ signal: signal() }), {
        code: "storage_unavailable",
    });
    await assert.rejects(runners.market({ signal: signal() }), {
        code: "storage_unavailable",
    });
});

test("the registered market job has bounded scheduling and reports partial, failed and deferred outcomes safely", async () => {
    const output: Record<string, unknown> = {
        updated: 3,
        failed: 1,
        deferred: 3,
        status: "partial",
        diagnostic: "private",
    };
    const job = createDomainJobs({
        market: async () => output,
        report: () => {},
    }).find((item) => item.id === "market");
    assert.ok(job);
    assert.equal(job.schedule, "7 * * * *");
    assert.equal(job.timezone, "UTC");
    assert.equal(job.timeoutMs, 120_000);
    const context = { signal: signal(), runId: "fixture-market-run" };
    assert.deepEqual(await job.run(context), {
        status: "partial",
        counts: { failed: 1, deferred: 3, succeeded: 3 },
        errorCode: "work_failed",
    });
    output.updated = 0;
    assert.equal((await job.run(context)).status, "failed");
    output.failed = 0;
    output.status = "deferred";
    assert.equal((await job.run(context)).status, "deferred");
});
