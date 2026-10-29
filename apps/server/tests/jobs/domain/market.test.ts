import assert from "node:assert/strict";
import { test } from "node:test";

import {
    createMarketRunners,
    useProMarket,
} from "../../../src/jobs/market/adapter.js";

const active = { features: ["market_data"] };
const signal = () => new AbortController().signal;

test("confirmed Pro features survive outages and explicit manual environment choices win", () => {
    assert.equal(useProMarket("metal", active, {}), true);
    assert.equal(useProMarket("crypto", active, {}), true);
    assert.equal(useProMarket("metal", { features: [] }, {}), false);
    for (const value of ["false", "true", ""]) {
        assert.equal(
            useProMarket("metal", active, {
                STASH_IS_GOLDAPI_API_ENABLED: value,
            }),
            false,
        );
        assert.equal(
            useProMarket("crypto", active, {
                STASH_COINMARKETCAP_API_KEY: value,
            }),
            false,
        );
    }
});

test("hourly Pro refresh preserves decimal strings and isolates failures without a paid fallback", async () => {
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
            now: () => new Date("2026-10-28T01:00:00Z"),
            save: async (data, options) => {
                saved.push(data);
                assert.equal(options.metals, true);
            },
            manualMetals: async () =>
                assert.fail("Pro failures never spend GoldAPI quota"),
        },
    );
    const result = await runners.market({ signal: signal() });
    assert.equal(result.failed, 1);
    assert.equal(result.updated, 6);
    assert.deepEqual(calls, ["BTC", "ETH"]);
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
