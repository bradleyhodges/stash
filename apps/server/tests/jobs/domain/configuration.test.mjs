import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, beforeEach, mock, test } from "node:test";

process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
let state;
const moduleUrl = (path) =>
    new URL(`../../../../../packages/${path}`, import.meta.url);

mock.module(moduleUrl("observability/server.ts"), {
    exports: {
        coreApplicationLogger: () => ({
            error: (event, details) => state.logs.push({ event, details }),
        }),
    },
});

mock.module(moduleUrl("database/instance-config/index.ts"), {
    exports: {
        getInstanceConfig: async () => {
            state.reads++;

            return state.config;
        },
    },
});
mock.module(moduleUrl("network/index.ts"), {
    exports: {
        closeConfiguredNetwork: async () => {},
        configuredFetch: async (url, init) => {
            state.requests.push({ url: String(url), init });

            return Response.json({
                status: "completed",
                output: [
                    {
                        type: "message",
                        content: [
                            {
                                type: "output_text",
                                text: JSON.stringify({
                                    result: "FAIL_IDENT_LOW_CONFIDENCE",
                                    confidence: 0,
                                    entity: null,
                                    brand: null,
                                    domain: null,
                                    location: null,
                                    abn: null,
                                    phone: null,
                                }),
                            },
                        ],
                    },
                ],
            });
        },
    },
});
mock.module(moduleUrl("database/transaction.ts"), {
    exports: { transactionClient: () => ({ end: async () => {} }) },
});
mock.module(moduleUrl("database/merchants/write.ts"), {
    exports: {
        merchantCommand: async (_worker, action, data) => {
            state.actions.push({ action, data });
            if (action === "match_rules")
                return {
                    processed: 0,
                    matched: 0,
                    ambiguous: 0,
                    remaining: false,
                };
            if (action === "claim") return state.jobs.shift() ?? null;
            if (action === "cooldowns") return [];

            return true;
        },
    },
});
mock.module(moduleUrl("database/wealth/metals/jobs.ts"), {
    exports: {
        syncMetalPrices: async () => {
            state.metalClaims++;

            return { updated: 3, failed: 0, status: "complete" };
        },
    },
});
mock.module(moduleUrl("database/stripe/store.ts"), {
    exports: {
        createStripeSyncStore: async () => {
            state.stripeStores++;

            return {
                claim: async () => {
                    state.stripeClaims++;

                    return [];
                },
            };
        },
    },
});
mock.module(moduleUrl("database/redbark/commands.ts"), {
    exports: {
        REDBARK_CONSUMER_LEASE_SECONDS: 330,
        redbarkCommand: async () => {
            state.redbarkCommands++;
            throw new Error("Unexpected Redbark command");
        },
    },
});

const { createDomainJobs } = await import("../../../src/jobs/domain.ts");
const jobs = createDomainJobs();
const run = (id, signal = new AbortController().signal) =>
    jobs.find((job) => job.id === id).run({ signal, runId: "fixture-run" });
beforeEach(() => {
    state = {
        config: {
            is_openai_api_enabled: false,
            is_brandfetch_api_enabled: false,
            is_goldapi_api_enabled: false,
            is_stripe_api_enabled: false,
            openai_api_key: "saved-openai-fixture",
            brandfetch_api_key: "saved-brandfetch-fixture",
            brandfetch_client_id: "saved-client-fixture",
            goldapi_api_key: "saved-gold-fixture",
            is_redbark_api_enabled: true,
            redbark_api_key: "",
            is_network_api_request_timeout_secs: 10,
        },
        reads: 0,
        requests: [],
        logs: [],
        actions: [],
        jobs: [],
        metalClaims: 0,
        stripeStores: 0,
        stripeClaims: 0,
        redbarkCommands: 0,
    };
});
after(() => mock.reset());

function paidStages() {
    return ["identify", "fallback", "logo"].map((stage) => ({
        id: stage,
        name: "Fixture",
        descriptor: "Fixture",
        country: "AU",
        stage,
        identity: stage === "logo" ? { domain: "example.com" } : null,
    }));
}

test("missing Redbark configuration skips claims and provider access", async () => {
    for (const id of ["redbark-snapshot", "redbark-drain"])
        assert.equal((await run(id)).status, "skipped");
    assert.equal(state.redbarkCommands, 0);
    assert.equal(state.requests.length, 0);
});

test("Redbark base URL restrictions fail before claims or credentialed requests", async () => {
    const previous = process.env.REDBARK_API_BASE_URL;
    state.config.redbark_api_key = "fixture-secret";
    try {
        for (const url of [
            "https://evil.test/v2",
            "http://api.redbark.com/v2",
            "https://api.redbark.com/v2?key=x",
            "https://user:secret@api.redbark.com/v2",
            "https://api.redbark.com/v3",
        ]) {
            process.env.REDBARK_API_BASE_URL = url;
            assert.deepEqual(await run("redbark-snapshot"), {
                status: "failed",
                errorCode: "work_failed",
            });
        }
        assert.equal(state.redbarkCommands, 0);
        assert.equal(state.requests.length, 0);
        assert.equal(state.logs.length, 5);
        assert.ok(
            state.logs.every(
                (entry) =>
                    entry.event === "jobs.failed" &&
                    entry.details.context.jobId === "redbark-snapshot" &&
                    entry.details.context.runId === "fixture-run" &&
                    typeof entry.details.error.message === "string" &&
                    typeof entry.details.error.stack === "string",
            ),
        );
        assert.doesNotMatch(
            JSON.stringify(state.logs),
            /fixture-secret|user:secret/,
        );
    } finally {
        if (previous === undefined) delete process.env.REDBARK_API_BASE_URL;
        else process.env.REDBARK_API_BASE_URL = previous;
    }
});

test("disabled merchant providers retain catalogue matching and defer paid stages without spending quota", async () => {
    const saved = { ...state.config };
    state.jobs = paidStages();
    const outcome = await run("merchants");
    assert.equal(outcome.status, "deferred");
    assert.equal(outcome.counts.deferred, 3);
    assert.equal(state.actions[0].action, "match_rules");
    assert.equal(state.requests.length, 0);
    assert.equal(
        state.actions.some(({ action }) => action === "reserve"),
        false,
    );
    assert.deepEqual(state.config, saved);
});

test("OpenAI can run without disabled Brandfetch and preserves the configured model", async () => {
    state.config.is_openai_api_enabled = true;
    state.jobs = [
        {
            id: "identify",
            stage: "identify",
            name: "Fixture",
            descriptor: "Fixture",
            country: "AU",
            researchAttempt: 1,
            identity: null,
        },
    ];
    const previous = process.env.MERCHANT_OPENAI_MODEL;
    process.env.MERCHANT_OPENAI_MODEL = "gpt-5.4-mini";
    try {
        assert.equal((await run("merchants")).status, "completed");
        assert.equal(state.requests.length, 1);
        assert.equal(
            state.requests[0].url,
            "https://api.openai.com/v1/responses",
        );
        assert.equal(
            state.requests[0].init.headers.authorization,
            "Bearer saved-openai-fixture",
        );
        assert.equal(
            JSON.parse(state.requests[0].init.body).model,
            "gpt-5.4-mini",
        );
    } finally {
        if (previous === undefined) delete process.env.MERCHANT_OPENAI_MODEL;
        else process.env.MERCHANT_OPENAI_MODEL = previous;
    }
});

test("disabled or missing GoldAPI skips reservation while enabling resumes the existing runner", async () => {
    assert.equal((await run("metals")).status, "skipped");
    assert.equal(state.metalClaims, 0);
    state.config.is_goldapi_api_enabled = true;
    state.config.goldapi_api_key = " ";
    assert.equal((await run("metals")).status, "skipped");
    assert.equal(state.metalClaims, 0);
    state.config.goldapi_api_key = "saved-gold-fixture";
    assert.equal((await run("metals")).status, "completed");
    assert.equal(state.metalClaims, 1);
});

test("disabled Stripe skips store construction and enabling resumes its existing leases", async () => {
    assert.equal((await run("stripe")).status, "skipped");
    assert.equal(state.stripeStores, 0);
    assert.equal(state.stripeClaims, 0);
    state.config.is_stripe_api_enabled = true;
    assert.equal((await run("stripe")).status, "completed");
    assert.equal(state.stripeStores, 1);
    assert.equal(state.stripeClaims, 1);
});

test("the operator command retains filters, paid quota and disabled provider behavior", async () => {
    state.jobs = paidStages();
    const saved = { ...state.config };
    const logs = [];
    const oldArguments = process.argv;
    const environment = mock.method(process, "loadEnvFile", () => {});
    const log = mock.method(console, "log", (value) =>
        logs.push(JSON.parse(value)),
    );
    const listeners = new Map(
        ["SIGINT", "SIGTERM"].map((signal) => [
            signal,
            process.listeners(signal),
        ]),
    );
    process.argv = [
        ...process.argv,
        "--named-only",
        "--skip-logos",
        "--daily-cap=23",
        "--concurrency=2",
        "--rounds=2",
    ];
    try {
        await import("../../../scripts/enrich-merchants.mjs");
        assert.equal(logs[0].deferred, 3);
        assert.equal(state.requests.length, 0);
        assert.equal(
            state.actions.some(({ action }) => action === "reserve"),
            false,
        );
        assert.ok(
            state.actions
                .filter(({ action }) => action === "claim")
                .every(
                    ({ data }) =>
                        data.only_named && data.skip_logos && !data.only_logos,
                ),
        );
        assert.deepEqual(state.config, saved);
        assert.match(
            environment.mock.calls[0].arguments[0],
            /packages[\\/]database[\\/]\.env$/,
        );
    } finally {
        process.argv = oldArguments;
        environment.mock.restore();
        log.mock.restore();
        for (const [signal, existing] of listeners)
            for (const listener of process.listeners(signal))
                if (!existing.includes(listener))
                    process.removeListener(signal, listener);
    }
});
