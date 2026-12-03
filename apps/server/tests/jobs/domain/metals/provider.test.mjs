import assert from "node:assert/strict";
import test from "node:test";

import {
    createGoldApiReader,
    GoldApiError,
} from "../../../../src/jobs/metals/provider.ts";
import { quote } from "./fixtures.mjs";

const key = "test-provider-key";
const signal = () => new AbortController().signal;
const code = (expected) => (error) =>
    error instanceof GoldApiError && error.code === expected;

test("reads the requested pair with a fixed host and preserves the quote context", async () => {
    const payload = quote("XAU", { additional_provider_field: "retained" });
    let calls = 0;
    const read = createGoldApiReader(key, async (url, init) => {
        calls++;
        assert.equal(url, "https://www.goldapi.io/api/price/XAU/AUD");
        assert.equal(init.method, "GET");
        assert.equal(init.cache, "no-store");
        assert.equal(init.redirect, "error");
        assert.equal(init.headers["x-access-token"], key);
        assert.ok(init.signal instanceof AbortSignal);

        return Response.json(payload);
    });
    const result = await read("XAU", "AUD", signal());
    assert.equal(calls, 1);
    assert.equal(result.pricePerGram, 100);
    assert.equal(result.pricePerTroyOunce, 3110.34768);
    assert.equal(
        result.observedAt,
        new Date(payload.timestamp * 1000).toISOString(),
    );
    assert.equal(
        result.marketOpenAt,
        new Date(payload.open_time * 1000).toISOString(),
    );
    assert.deepEqual(result.raw, payload);
    assert.deepEqual(result.spread, payload.spread);
    assert.deepEqual(result.range, payload.range);
    assert.deepEqual(result.meltPricePerGram, payload.melt_price_per_gram);
    assert.deepEqual(result.pricePerUnit, payload.price_per_unit);
    assert.deepEqual(result.currencyInfo, payload.currency_info);
});

test("platinum preserves unavailable market fields as null", async () => {
    const payload = quote("XPT", {
        open_price: null,
        prev_close_price: null,
        low_price: null,
        high_price: null,
        change_percent: null,
        range: null,
    });
    const result = await createGoldApiReader(key, async () =>
        Response.json(payload),
    )("XPT", "AUD", signal());
    for (const field of [
        "openPrice",
        "previousClosePrice",
        "lowPrice",
        "highPrice",
        "changePercent",
        "range",
    ])
        assert.equal(result[field], null);
    assert.equal(result.pricePerGram, 100);
    assert.deepEqual(result.raw, payload);
});

for (const [name, changes] of [
    ["wrong metal", { metal: "XAG" }],
    ["wrong currency", { currency: "USD" }],
    ["invalid unit", { unit: "ounce" }],
    ["zero price", { price: 0 }],
    ["negative price", { price: -1 }],
    ["string price", { price: "3110.34768" }],
    ["nonfinite price", { price: Infinity }],
    ["missing unit prices", { price_per_unit: undefined }],
    [
        "inconsistent ounce price",
        { price_per_unit: { gram: 100, troy_ounce: 2000 } },
    ],
    [
        "inconsistent gram price",
        { price_per_unit: { gram: 99, troy_ounce: 3110.34768 } },
    ],
    ["invalid spread", { spread: { value: -1, percentage: 1 } }],
    ["invalid context", { high_price: "high" }],
    ["invalid currency metadata", { currency_info: { code: 1 } }],
    ["future quote", { timestamp: Math.floor(Date.now() / 1000) + 3600 }],
    ["stale quote", { timestamp: Math.floor(Date.now() / 1000) - 8 * 86_400 }],
    ["invalid timestamp", { timestamp: 0 }],
])
    test(`rejects ${name} without retrying`, async () => {
        let calls = 0;
        const read = createGoldApiReader(key, async () => {
            calls++;

            return Response.json(quote("XAU", changes));
        });
        await assert.rejects(
            read("XAU", "AUD", signal()),
            code("goldapi_invalid_response"),
        );
        assert.equal(calls, 1);
    });

test("invalid pair cannot change the path or forward credentials", async () => {
    let calls = 0;
    const read = createGoldApiReader(key, async () => {
        calls++;

        return Response.json(quote());
    });
    for (const pair of [
        ["XPD", "AUD"],
        ["../XAU", "AUD"],
        ["XAU", "AUD?key=other"],
        ["XAU", "aud"],
    ])
        await assert.rejects(
            read(...pair, signal()),
            code("goldapi_invalid_request"),
        );
    assert.equal(calls, 0);
    assert.throws(
        () => createGoldApiReader(undefined),
        code("goldapi_not_configured"),
    );
    assert.throws(
        () => createGoldApiReader("\n"),
        code("goldapi_not_configured"),
    );
});

test("provider errors expose only safe codes and never retry", async () => {
    for (const [status, expected] of [
        [401, "goldapi_credentials"],
        [403, "goldapi_credentials"],
        [429, "goldapi_rate_limited"],
        [500, "goldapi_unavailable"],
        [302, "goldapi_unavailable"],
    ]) {
        let calls = 0;
        const read = createGoldApiReader(key, async () => {
            calls++;

            return new Response(`Provider message with ${key}`, { status });
        });
        await assert.rejects(read("XAU", "AUD", signal()), (error) => {
            assert.ok(code(expected)(error));
            assert.equal(error.status, status);
            assert.equal(String(error), `Error: ${expected}`);
            assert.equal(JSON.stringify(error).includes(key), false);

            return true;
        });
        assert.equal(calls, 1);
    }
});

test("network failures keep fixed public codes and retain their diagnostic cause", async () => {
    const cause = Object.assign(
        new Error("getaddrinfo ENOTFOUND www.goldapi.io"),
        { code: "ENOTFOUND" },
    );
    const failure = new Error(`Request failed for key ${key}`, { cause });
    const read = createGoldApiReader(key, async () => {
        throw failure;
    });
    await assert.rejects(read("XAU", "AUD", signal()), (error) => {
        assert.equal(String(error), "Error: goldapi_unavailable");
        assert.equal(error.cause, failure);
        assert.equal(error.cause.cause, cause);
        assert.equal(JSON.stringify(error).includes(key), false);

        return true;
    });
});

test("invalid JSON and failed body reads retain their local causes", async () => {
    const bodyFailure = new Error("socket closed before response completed");
    const response = new Response(
        new ReadableStream({
            start(controller) {
                controller.error(bodyFailure);
            },
        }),
    );
    await assert.rejects(
        createGoldApiReader(key, async () => response)("XAU", "AUD", signal()),
        (error) => {
            assert.ok(code("goldapi_invalid_response")(error));
            assert.equal(error.cause, bodyFailure);
            return true;
        },
    );
    await assert.rejects(
        createGoldApiReader(key, async () => new Response("not json"))(
            "XAU",
            "AUD",
            signal(),
        ),
        (error) => {
            assert.ok(code("goldapi_invalid_response")(error));
            assert.ok(error.cause instanceof SyntaxError);
            return true;
        },
    );
});

test("rejects oversized and malformed response bodies", async () => {
    for (const response of [
        new Response("x".repeat(65_537)),
        new Response("{}", { headers: { "content-length": "65537" } }),
        new Response("not json"),
        new Response(null),
    ])
        await assert.rejects(
            createGoldApiReader(key, async () => response)(
                "XAU",
                "AUD",
                signal(),
            ),
            code("goldapi_invalid_response"),
        );
});

test("cancelling during the body read closes the stream and returns a safe code", async () => {
    const controller = new AbortController();
    let cancelled = false;
    const response = new Response(
        new ReadableStream({
            pull() {
                controller.abort(new Error(`Sensitive ${key}`));
            },
            cancel() {
                cancelled = true;
            },
        }),
    );
    await assert.rejects(
        createGoldApiReader(key, async () => response)(
            "XAU",
            "AUD",
            controller.signal,
        ),
        code("goldapi_cancelled"),
    );
    assert.equal(cancelled, true);
});

test("an already cancelled run spends no provider request", async () => {
    let calls = 0;
    const read = createGoldApiReader(key, async () => {
        calls++;

        return Response.json(quote());
    });
    await assert.rejects(
        read("XAU", "AUD", AbortSignal.abort()),
        code("goldapi_cancelled"),
    );
    assert.equal(calls, 0);
});
