import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { handleMetalsRequest } from "../../app/cron/metals/_lib/handler.ts";
import { quote } from "./fixtures.mjs";

const secret = "test-cron-secret-123456";
const key = "test-provider-key";
const request = (authorization = `Bearer ${secret}`) =>
    new Request("https://api.example.test/cron/metals", {
        headers: authorization ? { authorization } : {},
    });

function dependencies(overrides = {}) {
    const calls = [];
    return {
        calls,
        secret,
        apiKey: key,
        syncPrices: async ({ signal, readPrice }) => {
            calls.push("sync");
            for (const metal of ["XAU", "XAG", "XPT"]) {
                const result = await readPrice(metal, "AUD", signal);
                assert.equal(result.metal, metal);
                assert.equal(result.currency, "AUD");
            }
            return { updated: 3, failed: 0, skipped: 0, status: "complete" };
        },
        fetcher: async (url) => {
            calls.push(url);
            return Response.json(
                quote(new URL(url).pathname.split("/").at(-2)),
            );
        },
        report: () => calls.push("report"),
        ...overrides,
    };
}

test("cron auth blocks both database and provider access", async () => {
    for (const authorization of [null, "Bearer invalid"]) {
        const deps = dependencies();
        const response = await handleMetalsRequest(
            request(authorization),
            deps,
        );
        assert.equal(response.status, 401);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.deepEqual(deps.calls, []);
    }
    const deps = dependencies({ secret: undefined });
    assert.equal((await handleMetalsRequest(request(), deps)).status, 503);
    assert.deepEqual(deps.calls, []);
});

test("missing provider key skips the database job and all requests", async () => {
    const deps = dependencies({ apiKey: undefined });
    const response = await handleMetalsRequest(request(), deps);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).skippedReason, "not_configured");
    assert.deepEqual(deps.calls, []);
});

test("authenticated cron passes the bounded reader into the database job", async () => {
    const deps = dependencies();
    const response = await handleMetalsRequest(request(), deps);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        updated: 3,
        failed: 0,
        skipped: 0,
        status: "complete",
    });
    assert.equal(deps.calls[0], "sync");
    assert.equal(deps.calls.length, 4);
    assert.equal(deps.calls.includes("report"), false);
});

test("partial jobs return failure status without provider details", async () => {
    const deps = dependencies({
        syncPrices: async () => ({
            updated: 2,
            failed: 1,
            skipped: 0,
            status: "partial",
        }),
    });
    const response = await handleMetalsRequest(request(), deps);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).failed, 1);
    assert.deepEqual(deps.calls, ["report"]);
});

test("unexpected job errors produce generic diagnostics without raw exceptions", async () => {
    const deps = dependencies({
        syncPrices: async () => {
            throw new Error(`Sensitive ${key}`);
        },
    });
    const response = await handleMetalsRequest(request(), deps);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "metal_prices_failed" });
    assert.deepEqual(deps.calls, ["report"]);
});

test("the shared scheduler contains exactly one daily metals invocation", () => {
    const config = JSON.parse(
        readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"),
    );
    assert.deepEqual(
        config.crons.filter(({ path }) => path === "/cron/metals"),
        [{ path: "/cron/metals", schedule: "5 0 * * *" }],
    );
});
