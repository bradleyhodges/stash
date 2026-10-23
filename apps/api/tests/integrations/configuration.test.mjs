import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, beforeEach, mock, test } from "node:test";

process.env.STASH_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const originalSecret = process.env.CRON_SECRET;
const secret = "integration-gates-cron-fixture";
let state;
const moduleUrl = (path) =>
    new URL(`../../../../packages/${path}`, import.meta.url);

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
mock.module(moduleUrl("observability/error.ts"), {
    exports: { captureSentryException: () => state.reports++ },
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
        redbarkCommand: async () => {
            state.redbarkCommands++;
            throw new Error("Unexpected Redbark command");
        },
    },
});

const { GET: merchants } = await import("../../app/cron/merchants/route.ts");
const { GET: metals } = await import("../../app/cron/metals/route.ts");
const { GET: stripe } = await import("../../app/cron/stripe/route.ts");
const { GET: redbark } = await import(
    "../../app/cron/redbark/consumer/route.ts"
);

beforeEach(() => {
    process.env.CRON_SECRET = secret;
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
        },
        reads: 0,
        requests: [],
        reports: 0,
        actions: [],
        jobs: [],
        metalClaims: 0,
        stripeStores: 0,
        stripeClaims: 0,
        redbarkCommands: 0,
    };
});
after(() => {
    mock.reset();
    if (originalSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalSecret;
});
const request = (authorization = `Bearer ${secret}`) =>
    new Request("https://api.example.test/cron/fixture", {
        headers: { authorization },
    });

test("unauthorized cron requests never read integration settings or claim work", async () => {
    for (const route of [merchants, metals, stripe, redbark])
        assert.equal((await route(request("Bearer invalid"))).status, 401);
    assert.equal(state.reads, 0);
    assert.equal(
        state.actions.length + state.metalClaims + state.stripeStores,
        0,
    );
});
test("unconfigured Redbark completes without claiming work or contacting a provider", async () => {
    const response = await redbark(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        status: "complete",
        skippedReason: "not_configured",
    });
    assert.equal(state.redbarkCommands, 0);
    assert.equal(state.requests.length, 0);
    assert.equal(state.reports, 0);
});
test("disabled merchant providers defer every paid stage while preserving saved credentials", async () => {
    const saved = { ...state.config };
    state.jobs = ["identify", "fallback", "logo"].map((stage) => ({
        id: stage,
        name: "Fixture",
        descriptor: "Fixture",
        country: "AU",
        stage,
        identity: stage === "logo" ? { domain: "example.com" } : null,
    }));
    const response = await merchants(request());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).deferred, 3);
    assert.equal(state.requests.length, 0);
    assert.equal(
        state.actions.some(({ action }) => action === "reserve"),
        false,
    );
    assert.equal(
        state.actions.filter(({ action }) => action === "defer").length,
        3,
    );
    assert.deepEqual(state.config, saved);
});
test("OpenAI can run without contacting disabled Brandfetch during deeper research", async () => {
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
    assert.equal((await merchants(request())).status, 200);
    assert.equal(state.requests.length, 1);
    assert.equal(state.requests[0].url, "https://api.openai.com/v1/responses");
    assert.equal(
        state.requests[0].init.headers.authorization,
        "Bearer saved-openai-fixture",
    );
});
test("disabled GoldAPI behaves like a missing key without reserving paid jobs", async () => {
    const response = await metals(request());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).skippedReason, "not_configured");
    assert.equal(state.metalClaims, 0);
    assert.equal(state.requests.length, 0);
    assert.equal(state.config.goldapi_api_key, "saved-gold-fixture");
    state.config.is_goldapi_api_enabled = true;
    assert.equal((await metals(request())).status, 200);
    assert.equal(state.metalClaims, 1);
});
test("disabled Stripe skips store construction and leases; enabling resumes the existing worker", async () => {
    const response = await stripe(request());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).skippedReason, "not_configured");
    assert.equal(state.stripeStores, 0);
    assert.equal(state.stripeClaims, 0);
    state.config.is_stripe_api_enabled = true;
    assert.equal((await stripe(request())).status, 200);
    assert.equal(state.stripeStores, 1);
    assert.equal(state.stripeClaims, 1);
});
test("the explicit enrichment command also honors disabled providers without changing saved keys", async () => {
    state.jobs = ["identify", "fallback", "logo"].map((stage) => ({
        id: stage,
        name: "Fixture",
        descriptor: "Fixture",
        country: "AU",
        stage,
        identity: stage === "logo" ? { domain: "example.com" } : null,
    }));
    const saved = { ...state.config };
    const logs = [];
    const loadEnvironment = mock.method(process, "loadEnvFile", () => {});
    const log = mock.method(console, "log", (value) =>
        logs.push(JSON.parse(value)),
    );
    const listeners = new Map(
        ["SIGINT", "SIGTERM"].map((signal) => [
            signal,
            process.listeners(signal),
        ]),
    );
    try {
        await import("../../scripts/enrich-merchants.mjs");
        assert.equal(logs[0].deferred, 3);
        assert.equal(state.requests.length, 0);
        assert.equal(
            state.actions.some(({ action }) => action === "reserve"),
            false,
        );
        assert.deepEqual(state.config, saved);
    } finally {
        loadEnvironment.mock.restore();
        log.mock.restore();
        for (const [signal, existing] of listeners)
            for (const listener of process.listeners(signal))
                if (!existing.includes(listener))
                    process.removeListener(signal, listener);
    }
});
