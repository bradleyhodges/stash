import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { RedbarkClient } from "../client.ts";
import { RedbarkApiError, RedbarkClientError } from "../errors.ts";
import { metadata } from "../http.ts";

const spec = JSON.parse(
    readFileSync(new URL("../spec/openapi.json", import.meta.url), "utf8"),
);
const json = (data, status = 200, headers = {}) =>
    Response.json(data, { status, headers });
const list = (data = [], next_page_url = null) => ({
    object: "list",
    data,
    next_page_url,
    previous_page_url: null,
});
const error = (code = "parameter_invalid", type = "invalid_request_error") => ({
    error: {
        type,
        code,
        message: "Provider detail",
        param: null,
        doc_url: "https://redbark.com/docs",
        request_id: "req_test",
    },
});
const client = (fetch, options = {}) =>
    new RedbarkClient({
        apiKey: "rbk_live_test",
        fetch,
        retryDelayMs: 0,
        ...options,
    });
const isCode = (code) => (error) =>
    error instanceof RedbarkClientError && error.code === code;

// Each operation is exercised against the independent source contract, including aliases.
for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
        test(`contract: ${operation.operationId}`, async () => {
            let calls = 0;
            const input = {};
            for (const p of operation.parameters ?? []) {
                if (p.required) {
                    input[p.in] ??= {};
                    input[p.in][p.name] = p.schema.pattern
                        ? "acct_test"
                        : "resource_test";
                }
            }
            const sdk = client(async (url, init) => {
                calls++;
                assert.equal(
                    new URL(url).pathname,
                    `/v2${path.replaceAll(/\{([^}]+)\}/g, (_match, name) => input.path[name])}`,
                );
                assert.equal(init.method, method.toUpperCase());
                assert.equal(
                    init.headers.get("Authorization"),
                    "Bearer rbk_live_test",
                );
                assert.equal(
                    init.headers.get("Redbark-Version"),
                    spec.info.version,
                );
                assert.equal(init.cache, "no-store");
                assert.equal(init.redirect, "error");
                if (operation.requestBody?.required)
                    assert.equal(init.body, "{}");

                return json({ object: "test" });
            });
            if (operation.requestBody?.required) input.body = {};
            const name = operation.operationId.replace(/_([a-z])/g, (_, c) =>
                c.toUpperCase(),
            );
            assert.deepEqual(await sdk[name](input), { object: "test" });
            assert.equal(calls, 1);
        });
    }
}

test("serializes bracket arrays, scalar strings, zero values and encoded path segments", async () => {
    const urls = [];
    const sdk = client(async (url) => {
        urls.push(new URL(url));

        return json({});
    });
    await sdk.listSyncs({
        query: {
            status: ["failed", "cancelled"],
            "include[]": ["latest_run"],
            enabled: "false",
            limit: 100,
        },
    });
    assert.deepEqual(urls[0].searchParams.getAll("status[]"), [
        "failed",
        "cancelled",
    ]);
    assert.deepEqual(urls[0].searchParams.getAll("include[]"), ["latest_run"]);
    assert.equal(urls[0].searchParams.get("enabled"), "false");
    await sdk.getSync({ path: { id: "sync_a/b?x=#&" } });
    assert.equal(urls[1].pathname, "/v2/syncs/sync_a%2Fb%3Fx%3D%23%26");
    assert.equal(urls[1].search, "");
});

test("validates required and unknown parameters and bounds before fetch", async () => {
    const sdk = client(async () => assert.fail("must not fetch"));
    for (const input of [
        { query: { limit: 0 } },
        { query: { limit: 101 } },
        { query: { limit: 1.5 } },
        { query: { limit: NaN } },
        { query: { unexpected: true } },
        { query: { enabled: false } },
        { query: { status: [null] } },
    ]) {
        await assert.rejects(sdk.listSyncs(input), isCode("validation"));
    }
    await assert.rejects(
        sdk.getTransaction({ path: { id: "txn_x" } }),
        isCode("validation"),
    );
    await assert.rejects(sdk.createApiKey(), isCode("validation"));
    for (const id of ["", ".", "..", "\ud800"])
        await assert.rejects(
            sdk.getSync({ path: { id } }),
            isCode("validation"),
        );
});

test("applies generated path patterns and query length limits before fetch", async () => {
    const sdk = client(async () => assert.fail("must not fetch"));
    await assert.rejects(
        sdk.getAccountBalance({ path: { account: "other_account" } }),
        isCode("validation"),
    );
    await assert.rejects(
        sdk.listInstitutions({ query: { country: "AUS" } }),
        isCode("validation"),
    );
    await assert.rejects(
        sdk.listInstitutions({ query: { q: "a".repeat(101) } }),
        isCode("validation"),
    );
});

test("rejects insecure URLs, credentials and invalid configuration", () => {
    for (const baseUrl of [
        "http://api.redbark.com/v2",
        "https://user:pass@api.redbark.com/v2",
        "https://api.redbark.com/v2?x=1",
        "https://api.redbark.com/v2#x",
        "bad",
    ])
        assert.throws(
            () => client(fetch, { baseUrl }),
            isCode("configuration"),
        );
    for (const apiKey of ["", "a\r\nb", "\u2603"])
        assert.throws(() => client(fetch, { apiKey }), isCode("validation"));
    for (const options of [
        { timeoutMs: 0 },
        { maxRetries: 6 },
        { maxResponseBytes: 0 },
        { retryDelayMs: Infinity },
    ])
        assert.throws(() => client(fetch, options), isCode("configuration"));
});

test("retries safe reads and returns response metadata", async () => {
    let calls = 0;
    const sdk = client(async () =>
        ++calls === 1
            ? json(error(), 503, { "Retry-After": "0" })
            : json({}, 200, {
                  "Request-Id": "req_ok",
                  "Redbark-Version": spec.info.version,
                  "X-RateLimit-Limit": "60",
                  "X-RateLimit-Remaining": "59",
                  "X-RateLimit-Reset": "123",
                  "Idempotent-Replayed": "true",
              }),
    );
    const response = await sdk.requestWithResponse("get_me");
    assert.equal(calls, 2);
    assert.equal(response.metadata.requestId, "req_ok");
    assert.deepEqual(response.metadata.rateLimit, {
        limit: 60,
        remaining: 59,
        reset: 123,
    });
    assert.equal(response.metadata.idempotentReplayed, true);
});

test("preserves truncation in the public transaction response", async () => {
    const truncated = client(async () =>
        json(list(), 200, { "X-Redbark-Truncated": "true" }),
    );
    const complete = client(async () => json(list()));

    const partialPage =
        await truncated.requestWithResponse("list_transactions");
    const completePage =
        await complete.requestWithResponse("list_transactions");

    assert.equal(partialPage.metadata.truncated, true);
    assert.equal(completePage.metadata.truncated, false);
});

test("mutation retry requires a caller key and preserves exact body and key", async () => {
    const calls = [];
    const sdk = client(async (_url, init) => {
        calls.push(init);

        return calls.length % 2 ? json(error(), 500) : json({});
    });
    const input = {
        path: { id: "sync_test" },
        body: { enabled: false, metadata: { removed: null } },
    };
    await assert.rejects(sdk.updateSync(input), RedbarkApiError);
    assert.equal(calls.length, 1);
    calls.length = 0;
    await sdk.updateSync(input, { idempotencyKey: "action_123" });
    assert.equal(calls.length, 2);
    for (const call of calls) {
        assert.equal(call.body, JSON.stringify(input.body));
        assert.equal(call.headers.get("Idempotency-Key"), "action_123");
    }
});

test("DELETE can retry with idempotency; PATCH cannot", async () => {
    let calls = 0;
    const sdk = client(async () =>
        ++calls % 2 ? json(error(), 500) : json({}),
    );
    await sdk.deleteSync(
        { path: { id: "sync_x" } },
        { idempotencyKey: "delete_1" },
    );
    assert.equal(calls, 2);
    await assert.rejects(
        sdk.patchSync(
            { path: { id: "sync_x" }, body: {} },
            { idempotencyKey: "patch_1" },
        ),
        isCode("validation"),
    );
    await assert.rejects(
        sdk.patchSync({ path: { id: "sync_x" }, body: {} }),
        RedbarkApiError,
    );
    assert.equal(calls, 3);
});

for (const status of [400, 401, 403, 404, 409, 410, 424]) {
    test(`does not retry definitive HTTP ${status}`, async () => {
        let calls = 0;
        const sdk = client(async () => {
            calls++;

            return json(error(), status, { "Request-Id": "req_error" });
        });
        await assert.rejects(
            sdk.getMe(),
            (e) =>
                e instanceof RedbarkApiError &&
                e.status === status &&
                e.requestId === "req_error" &&
                e.error.code === "parameter_invalid",
        );
        assert.equal(calls, 1);
    });
}

test("retries in-use idempotency conflicts, but not reused keys", async () => {
    let calls = 0;
    const sdk = client(async () =>
        ++calls === 1
            ? json(error("idempotency_key_in_use", "idempotency_error"), 409)
            : json({}),
    );
    await sdk.runSync({ path: { id: "sync_x" } }, { idempotencyKey: "key" });
    assert.equal(calls, 2);
});

test("retry budget is finite and large Retry-After is not shortened", async () => {
    let calls = 0;
    const sdk = client(async () => {
        calls++;

        return json(error(), 429);
    });
    await assert.rejects(sdk.getMe(), RedbarkApiError);
    assert.equal(calls, 3);
    calls = 0;
    const slow = client(async () => {
        calls++;

        return json(error(), 429, { "Retry-After": "3600" });
    });
    await assert.rejects(
        slow.getMe(),
        (e) => e.metadata.retryAfterMs === 3_600_000,
    );
    assert.equal(calls, 1);
    const date = new Date(Date.now() + 60_000).toUTCString();
    assert.ok(
        metadata(json({}, 429, { "Retry-After": date })).retryAfterMs > 58_000,
    );
});

test("network failures retain diagnostic causes behind fixed messages and retry reads but not unsafe writes", async () => {
    let calls = 0;
    const failure = new Error("secret request data", {
        cause: Object.assign(new Error("socket closed"), {
            code: "ECONNRESET",
        }),
    });
    const sdk = client(async () => {
        calls++;
        throw failure;
    });
    await assert.rejects(
        sdk.getMe(),
        (e) =>
            isCode("network")(e) &&
            !e.message.includes("secret") &&
            e.cause === failure &&
            !JSON.stringify(e).includes("secret"),
    );
    assert.equal(calls, 3);
    await assert.rejects(
        sdk.runSync({ path: { id: "sync_x" } }),
        isCode("network"),
    );
    assert.equal(calls, 4);
});

test("deadline includes fetch, body read and retry wait", async () => {
    await assert.rejects(
        client(() => new Promise(() => {}), { timeoutMs: 10 }).getMe(),
        isCode("timeout"),
    );
    let cancelled = false;
    const body = new ReadableStream({
        cancel() {
            cancelled = true;
        },
    });
    await assert.rejects(
        client(async () => new Response(body), { timeoutMs: 10 }).getMe(),
        isCode("timeout"),
    );
    assert.equal(cancelled, true);
    await assert.rejects(
        client(async () => json(error(), 429, { "Retry-After": "1" }), {
            timeoutMs: 10,
        }).getMe(),
        isCode("timeout"),
    );
});

test("caller cancellation aborts fetch and pre-aborted requests never dispatch", async () => {
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
        client(async () => assert.fail()).getMe(
            {},
            { signal: controller.signal },
        ),
        isCode("aborted"),
    );
    const active = new AbortController();
    let signal;
    const pending = client((_url, init) => {
        signal = init.signal;

        return new Promise(() => {});
    }).getMe({}, { signal: active.signal });
    active.abort();
    await assert.rejects(pending, isCode("aborted"));
    assert.equal(signal.aborted, true);
});

test("rejects invalid JSON, non-objects and oversized success responses", async () => {
    for (const response of [
        new Response("not json"),
        json(null),
        json([]),
        new Response(null),
    ])
        await assert.rejects(
            client(async () => response).getMe(),
            isCode("invalid_response"),
        );
    await assert.rejects(
        client(async () => json({ large: "x".repeat(100) }), {
            maxResponseBytes: 32,
        }).getMe(),
        isCode("invalid_response"),
    );
    await assert.rejects(
        client(
            async () =>
                new Response("<html>bad gateway</html>", { status: 502 }),
            { maxRetries: 0 },
        ).getMe(),
        (e) =>
            e instanceof RedbarkApiError &&
            e.error === null &&
            e.cause.cause instanceof SyntaxError,
    );
});

test("response stream failures retain the original local cause", async () => {
    const failure = Object.assign(
        new Error("socket terminated during body read"),
        { code: "ECONNRESET" },
    );
    const sdk = client(
        async () =>
            new Response(
                new ReadableStream({
                    start(controller) {
                        controller.error(failure);
                    },
                }),
            ),
        { maxRetries: 0 },
    );
    await assert.rejects(sdk.getMe(), (error) => {
        assert.ok(isCode("network")(error));
        assert.equal(error.cause, failure);
        return true;
    });
});

test("JSON bodies reject cycles and BigInt; no-store provider header is explicit", async () => {
    const cyclic = {};
    cyclic.self = cyclic;
    const sdk = client(async (_url, init) => {
        assert.equal(init.headers.get("Cache-Control"), "no-store");

        return json({});
    });
    await assert.rejects(
        sdk.updateSync({ path: { id: "sync_x" }, body: cyclic }),
        isCode("validation"),
    );
    await assert.rejects(
        sdk.updateSync({ path: { id: "sync_x" }, body: { x: 1n } }),
        isCode("validation"),
    );
    await sdk.getAccountBalance(
        { path: { account: "acct_x" } },
        { noStore: true },
    );
});

test("pagination is lazy and follows opaque URLs without replaying initial filters", async () => {
    const urls = [];
    const sdk = client(async (url) => {
        urls.push(url);

        return json(
            urls.length === 1
                ? list(
                      [{ id: "first" }],
                      "https://api.redbark.com/v2/transactions?page=opaque",
                  )
                : list([{ id: "second" }]),
        );
    });
    const iterator = sdk.iterate("list_transactions", {
        query: { account: "acct_x", limit: 2 },
    });
    assert.equal(urls.length, 0);
    assert.deepEqual((await iterator.next()).value, { id: "first" });
    assert.equal(urls.length, 1);
    assert.deepEqual((await iterator.next()).value, { id: "second" });
    assert.equal(
        urls[1],
        "https://api.redbark.com/v2/transactions?page=opaque",
    );
    assert.equal((await iterator.next()).done, true);
});

test("early break does not prefetch the next page", async () => {
    let calls = 0;
    const sdk = client(async () => {
        calls++;

        return json(list([{ id: "one" }, { id: "two" }], "?page=next"));
    });
    for await (const _item of sdk.iterate("list_accounts")) break;
    assert.equal(calls, 1);
});

for (const next of [
    "https://evil.example/v2/accounts",
    "http://api.redbark.com/v2/accounts",
    "https://user:pass@api.redbark.com/v2/accounts",
    "https://api.redbark.com/v2/api_keys",
    "https://api.redbark.com/v2/accounts#fragment",
    "https://api.redbark.com/v2/accounts",
]) {
    test(`rejects unsafe or repeated pagination URL: ${next}`, async () => {
        let calls = 0;
        const sdk = client(async () => {
            calls++;

            return json(list([], next));
        });
        await assert.rejects(async () => {
            for await (const _page of sdk.pages("list_accounts")) {
                /* Consume all pages. */
            }
        }, isCode("pagination"));
        assert.equal(calls, 1);
    });
}

test("pagination rejects malformed envelopes and enforces page bounds", async () => {
    const malformed = client(async () => json({ object: "list", data: [] }));
    await assert.rejects(
        malformed.pages("list_accounts").next(),
        isCode("invalid_response"),
    );
    const sdk = client(async () => json(list([], "?page=next")));
    const pages = sdk.pages("list_accounts", {}, { maxPages: 1 });
    await pages.next();
    await assert.rejects(pages.next(), isCode("pagination"));
});

test("cancellation between yielded items stops without another fetch", async () => {
    const controller = new AbortController();
    let calls = 0;
    const sdk = client(async () => {
        calls++;

        return json(list([{ id: "first" }, { id: "second" }]));
    });
    const items = sdk.iterate(
        "list_accounts",
        {},
        { signal: controller.signal },
    );
    await items.next();
    controller.abort();
    await assert.rejects(items.next(), isCode("aborted"));
    assert.equal(calls, 1);
});

test("prototype names are not accepted as operations", async () => {
    const sdk = client(async () => assert.fail("must not fetch"));
    for (const operation of ["__proto__", "constructor", "toString"]) {
        await assert.rejects(sdk.request(operation), isCode("validation"));
        await assert.rejects(sdk.pages(operation).next(), isCode("pagination"));
    }
});

test("reused idempotency keys are definitive even on keyed mutations", async () => {
    let calls = 0;
    const sdk = client(async () => {
        calls++;

        return json(error("idempotency_key_reused", "idempotency_error"), 409);
    });
    await assert.rejects(
        sdk.runSync({ path: { id: "sync_x" } }, { idempotencyKey: "reused" }),
        RedbarkApiError,
    );
    assert.equal(calls, 1);
});
