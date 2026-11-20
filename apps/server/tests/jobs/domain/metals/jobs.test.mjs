import assert from "node:assert/strict";
import { after, mock, test } from "node:test";

let scenario;
const transactionUrl = new URL(
    "../../../../../../packages/database/transaction.ts",
    import.meta.url,
);
const repositoryUrl = new URL(
    "../../../../../../packages/database/wealth/metals/repository.ts",
    import.meta.url,
);

mock.module(transactionUrl, {
    exports: {
        inTransaction: async (work) => {
            const result = await work(async (strings, requestId) => {
                assert.match(strings.join("?"), /set status='failed'/);
                scenario.failures.push(requestId);
            });
            scenario.events.push("commit");

            return result;
        },
    },
});
mock.module(repositoryUrl, {
    exports: {
        claimMetalRequest: async (_sql, metal) => {
            scenario.events.push(`claim:${metal}`);

            return scenario.skip.includes(metal)
                ? null
                : { id: `request-${metal}`, currency: "AUD" };
        },
        recordMetalPrice: async (_sql, requestId, quote) => {
            if (scenario.persistenceFailure === quote.metal)
                throw new Error("Fixture persistence failure");
            scenario.saved.push({ requestId, quote });
        },
    },
});

const { syncMetalPrices } = await import(
    "../../../../../../packages/database/wealth/metals/jobs.ts"
);
after(() => mock.reset());

function setup(overrides = {}) {
    scenario = {
        events: [],
        failures: [],
        saved: [],
        skip: [],
        persistenceFailure: null,
        ...overrides,
    };

    return scenario;
}

test("skipped daily claims never spend a provider request", async () => {
    const state = setup({ skip: ["XAU", "XAG", "XPT"] });
    const result = await syncMetalPrices({
        signal: new AbortController().signal,
        readPrice: async () => assert.fail("Skipped claims must not fetch"),
    });
    assert.deepEqual(result, {
        updated: 0,
        failed: 0,
        skipped: 3,
        status: "complete",
    });
    assert.deepEqual(state.saved, []);
    assert.deepEqual(state.failures, []);
});

test("only claimed metals fetch after their reservation commits", async () => {
    const state = setup({ skip: ["XAU", "XPT"] });
    const signal = new AbortController().signal;
    const calls = [];
    const result = await syncMetalPrices({
        signal,
        readPrice: async (metal, currency, receivedSignal) => {
            calls.push(metal);
            assert.equal(currency, "AUD");
            assert.equal(receivedSignal, signal);
            assert.deepEqual(state.events.slice(-2), ["claim:XAG", "commit"]);

            return { metal, currency };
        },
    });
    assert.deepEqual(calls, ["XAG"]);
    assert.deepEqual(result, {
        updated: 1,
        failed: 0,
        skipped: 2,
        status: "complete",
    });
    assert.deepEqual(state.saved, [
        { requestId: "request-XAG", quote: { metal: "XAG", currency: "AUD" } },
    ]);
});

test("a failed provider response is recorded while remaining metals continue", async () => {
    const state = setup();
    const calls = [];
    const reports = [];
    const failure = new Error("Fixture provider failure");
    const result = await syncMetalPrices({
        signal: new AbortController().signal,
        readPrice: async (metal, currency) => {
            calls.push(metal);
            if (metal === "XAU") throw failure;

            return { metal, currency };
        },
        reportFailure: (error, context) => reports.push({ error, context }),
    });
    assert.deepEqual(reports, [
        {
            error: failure,
            context: {
                metal: "XAU",
                currency: "AUD",
                requestId: "request-XAU",
                stage: "fetch",
            },
        },
    ]);
    assert.deepEqual(calls, ["XAU", "XAG", "XPT"]);
    assert.deepEqual(state.failures, ["request-XAU"]);
    assert.deepEqual(
        state.saved.map(({ quote }) => quote.metal),
        ["XAG", "XPT"],
    );
    assert.deepEqual(result, {
        updated: 2,
        failed: 1,
        skipped: 0,
        status: "partial",
    });
});

test("failed persistence does not count as an update or block remaining metals", async () => {
    const state = setup({ persistenceFailure: "XAU" });
    const reports = [];
    const result = await syncMetalPrices({
        signal: new AbortController().signal,
        readPrice: async (metal, currency) => ({ metal, currency }),
        reportFailure: (error, context) => reports.push({ error, context }),
    });
    assert.equal(reports[0].error.message, "Fixture persistence failure");
    assert.deepEqual(reports[0].context, {
        metal: "XAU",
        currency: "AUD",
        requestId: "request-XAU",
        stage: "save",
    });
    assert.deepEqual(state.failures, ["request-XAU"]);
    assert.deepEqual(
        state.saved.map(({ quote }) => quote.metal),
        ["XAG", "XPT"],
    );
    assert.equal(result.updated, 2);
    assert.equal(result.failed, 1);
    assert.equal(result.status, "partial");
});

test("an aborted run cannot reserve or fetch another metal", async () => {
    const state = setup();
    const controller = new AbortController();
    await assert.rejects(
        syncMetalPrices({
            signal: controller.signal,
            reportFailure: () =>
                assert.fail(
                    "Expected cancellation must not report a provider failure",
                ),
            readPrice: async () => {
                controller.abort();
                throw new Error("Fixture cancellation");
            },
        }),
        { name: "AbortError" },
    );
    assert.deepEqual(
        state.events.filter((event) => event.startsWith("claim:")),
        ["claim:XAU"],
    );
    assert.deepEqual(state.failures, ["request-XAU"]);
    assert.deepEqual(state.saved, []);
});
