import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, mock, test } from "node:test";

let scenario;
const priorSecret = process.env.CRON_SECRET;
const secret = "wealth-cron-test-secret";

mock.module(
    new URL("../../../../packages/database/wealth/jobs.ts", import.meta.url),
    {
        exports: {
            captureDailySnapshots: async (signal) => {
                scenario.signals.push(signal);
                if (scenario.error) throw scenario.error;
                return scenario.result;
            },
        },
    },
);
mock.module(
    new URL("../../../../packages/observability/error.ts", import.meta.url),
    {
        exports: {
            captureSentryException: (error, options) => {
                scenario.reports.push({ error, options });
            },
        },
    },
);

const { GET } = await import("../../app/cron/wealth/route.ts");
after(() => {
    mock.reset();
    if (priorSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = priorSecret;
});

function setup(overrides = {}) {
    process.env.CRON_SECRET = secret;
    scenario = {
        signals: [],
        reports: [],
        result: { captured: 2, failed: 0, status: "complete" },
        ...overrides,
    };
    return scenario;
}

const request = (authorization = `Bearer ${secret}`) =>
    new Request("https://api.example.test/cron/wealth", {
        headers: authorization ? { authorization } : {},
    });

test("unauthorized requests cannot start wealth captures", async () => {
    const state = setup();
    assert.equal((await GET(request(null))).status, 401);
    assert.equal((await GET(request("Bearer invalid"))).status, 401);
    assert.deepEqual(state.signals, []);
});

test("successful and pending batches return their counts without caching", async () => {
    for (const [status, expected] of [
        ["complete", 200],
        ["pending", 202],
    ]) {
        const state = setup({ result: { captured: 1, failed: 0, status } });
        const response = await GET(request());
        assert.equal(response.status, expected);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.deepEqual(await response.json(), state.result);
        assert.equal(state.signals.length, 1);
        assert.deepEqual(state.reports, []);
    }
});

test("partial failures retain counts and report a failed request", async () => {
    const state = setup({
        result: { captured: 1, failed: 1, status: "complete" },
    });
    const response = await GET(request());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), state.result);
    assert.equal(state.reports.length, 1);
    assert.match(state.reports[0].error.message, /wealth_snapshot_job/);
    assert.equal(state.reports[0].options.tags.feature, "wealth.snapshots");
});

test("unexpected errors retain the original operator diagnostic while the response is generic", async () => {
    const error = new Error("Fixture database connection failed");
    const state = setup({ error });
    const response = await GET(request());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
        error: "wealth_snapshot_failed",
    });
    assert.equal(state.reports[0].error, error);
});

test("the shared scheduler invokes the idempotent wealth job hourly", () => {
    const config = JSON.parse(
        readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"),
    );
    assert.deepEqual(
        config.crons.filter(({ path }) => path === "/cron/wealth"),
        [{ path: "/cron/wealth", schedule: "15 * * * *" }],
    );
});
