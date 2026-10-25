import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RedbarkApiError } from "@repo/redbark";
import { handle } from "../../app/cron/redbark/consumer/_lib/handler.ts";
import {
    ConsumerError,
    sanitize,
} from "../../app/cron/redbark/consumer/_lib/model.ts";
import { operations } from "../../app/cron/redbark/consumer/_lib/operations.ts";
import {
    nextToken,
    pageCommit,
    requestInput,
    splitWindow,
} from "../../app/cron/redbark/consumer/_lib/page.ts";
import {
    children,
    hasScope,
    job,
    roots,
} from "../../app/cron/redbark/consumer/_lib/planner.ts";
import { consume } from "../../app/cron/redbark/consumer/_lib/worker.ts";

const contract = JSON.parse(
    readFileSync(
        new URL(
            "../../../../packages/redbark/spec/openapi.json",
            import.meta.url,
        ),
        "utf8",
    ),
);
const started = "2026-10-08T00:00:00.000Z";
const profile = {
    id: "acc_test",
    object: "account",
    key: {
        scopes: [
            "data:read",
            "connections:read",
            "syncs:read",
            "rules:read",
            "categories:read",
            "destinations:read",
            "events:read",
            "keys:write",
        ],
    },
};
const meta = {
    status: 200,
    truncated: false,
    requestId: "req_test",
    retryAfterMs: null,
};
const list = (data = [], next_page_url = null) => ({
    object: "list",
    data,
    next_page_url,
    previous_page_url: null,
});
const task = (spec, state = {}) => ({
    id: "task",
    cycle_id: "cycle",
    spec,
    state,
    revision: 0,
    attempts: 0,
    pages: 0,
});
const code = (value) => (error) =>
    error instanceof ConsumerError && error.code === value;
const account = (provider = "fiskil", category = "banking") => ({
    id: "acct_a",
    object: "account_item",
    provider,
    category,
    institution: { name: "Test Bank" },
});
const transaction = {
    object: "transaction",
    id: "txn_a",
    account: "acct_a",
    date: "2026-10-01",
    amount: { amount: 1234, currency: "aud" },
};
const transactionTask = () =>
    task(
        job(
            "list_transactions",
            {
                query: {
                    account: "acct_a",
                    from: "2019-10-11T00:00:00.000Z",
                    to: started,
                    include_pending: "true",
                    limit: 100,
                },
            },
            "transaction",
            "acct_a",
        ),
    );

test("operation allowlist agrees with official paths, scopes and rate tiers", () => {
    for (const [operation, [path, scope, tier]] of Object.entries(operations)) {
        assert.equal(contract.paths[path].get.operationId, operation);
        assert.equal(contract.paths[path].get["x-redbark-scope"], scope);
        assert.equal(contract.paths[path].get["x-redbark-tier"], tier);
    }
    for (const root of roots()) assert.ok(operations[root.operation]);
    assert.equal(new Set(roots().map((j) => j.key)).size, roots().length);
});

test("banking, document and brokerage discovery requests complete appropriate feeds", () => {
    const spec = roots().find((j) => j.operation === "list_accounts");
    const banking = children(spec, [account()], started);
    assert.deepEqual(
        banking.map((j) => j.kind),
        ["balance", "account_details", "transaction"],
    );
    const query = banking[2].input.query;
    assert.equal(query.include_pending, "true");
    assert.equal(query.from, "2019-10-11T00:00:00.000Z");
    assert.equal(query.to, started);
    const documents = children(spec, [account("documents")], started);
    assert.deepEqual(
        documents.map((j) => j.kind),
        ["transaction"],
    );
    assert.equal(documents[0].input.query.from, "0001-01-01");
    assert.deepEqual(
        children(spec, [account("snaptrade", "brokerage")], started).map(
            (j) => j.kind,
        ),
        ["holding", "trade"],
    );
    assert.throws(
        () => children(spec, [account("new", "unknown")], started),
        code("unknown_account_category"),
    );
});

test("destinations discover all hierarchy levels including both YNAB child feeds", () => {
    const root = roots().find((j) => j.operation === "list_destinations");
    const specs = children(
        root,
        [
            { id: "dest_y", type: "ynab" },
            { id: "dest_s", type: "sheets" },
            { id: "dest_a", type: "airtable" },
            { id: "dest_n", type: "notion" },
            { id: "dest_w", type: "webhook" },
        ],
        started,
    );
    assert.deepEqual(
        specs.map((j) => j.input.query.type),
        ["budget", "spreadsheet", "base", "database"],
    );
    assert.deepEqual(
        children(specs[0], [{ id: "budget_1", type: "budget" }], started).map(
            (j) => j.input.query,
        ),
        [
            { type: "account", parent: "budget_1" },
            { type: "category", parent: "budget_1" },
        ],
    );
});

test("events discover full details and non-enumerable hosted sessions", () => {
    const root = roots().find((j) => j.operation === "list_events");
    const detail = children(root, [{ id: "evt_1" }], started)[0];
    assert.equal(detail.operation, "get_event");
    assert.equal(
        children(
            detail,
            [{ related_object: { id: "ls_1", type: "link_session" } }],
            started,
        )[0].operation,
        "get_link_session",
    );
    assert.equal(
        children(
            detail,
            [{ related_object: { id: "dl_1", type: "destination_link" } }],
            started,
        )[0].operation,
        "get_destination_link",
    );
    const result = pageCommit(
        task(root),
        list([{ id: "evt_1", object: "event" }]),
        meta,
        new URL("https://api.redbark.com/v2/events"),
        started,
    );
    assert.deepEqual(result.records, []); // Never overwrite full detail with a sparse list projection.
    assert.equal(result.children.length, 1);
});

test("provider directories cannot reconcile silent outages; Plaid uses connected institution search", () => {
    assert.ok(
        roots()
            .filter((j) => j.kind === "institution")
            .every((j) => !j.reconcile),
    );
    const jobs = children(
        roots().find((j) => j.kind === "account_item"),
        [account("plaid")],
        started,
    );
    const directory = jobs.find((j) => j.kind === "institution");
    assert.equal(directory.input.query.q, "Test Bank");
    assert.equal(directory.reconcile, false);
});

test("scope evaluation recognizes write-implies-read without inventing write access", () => {
    assert.equal(
        hasScope({ key: { scopes: ["syncs:write"] } }, "syncs:read"),
        true,
    );
    assert.equal(
        hasScope({ key: { scopes: ["syncs:read"] } }, "syncs:write"),
        false,
    );
    assert.equal(hasScope({ key: null }, "events:read"), true);
});

test("non-windowed pagination checkpoints contain only JSON values and resume to completion", () => {
    const spec = job(
        "list_institutions",
        { query: { provider: "fiskil", limit: 100 } },
        "institution",
        "",
        false,
    );
    const expected = new URL("https://api.redbark.com/v2/institutions");
    const first = pageCommit(
        task(spec),
        list([], "?page=next"),
        meta,
        expected,
        started,
    );
    // The database command validates JSON before serializing; undefined is rejected there.
    assert.deepEqual(first.state, JSON.parse(JSON.stringify(first.state)));
    assert.equal(first.complete, false);
    const resumed = task(spec, first.state);
    assert.deepEqual(requestInput(resumed), {
        query: { provider: "fiskil", limit: 100, page: "next" },
    });
    const last = pageCommit(resumed, list(), meta, expected, started);
    assert.equal(last.complete, true);
    assert.deepEqual(last.state, {});
});

test("pagination stores opaque tokens and preserves immutable account/date filters", () => {
    const t = transactionTask();
    const commit = pageCommit(
        t,
        list([transaction], "https://api.redbark.com/v2/transactions?page=abc"),
        meta,
        new URL("https://api.redbark.com/v2/transactions"),
        started,
    );
    assert.equal(commit.complete, false);
    assert.equal(commit.state.page, "abc");
    const input = requestInput({ ...t, state: commit.state });
    assert.equal(input.query.page, "abc");
    assert.equal(input.query.account, "acct_a");
    assert.equal(input.query.from, t.spec.input.query.from);
    assert.equal(commit.records[0].payload.amount.amount, 1234);
});

test("truncation subdivides the original window and never completes reconciliation", () => {
    const t = transactionTask();
    t.state.page = "ceiling";
    const commit = pageCommit(
        t,
        list([transaction], "?page=more"),
        { ...meta, truncated: true },
        new URL("https://api.redbark.com/v2/transactions"),
        started,
    );
    assert.equal(commit.complete, false);
    assert.equal(commit.state.page, undefined);
    assert.equal(commit.state.windows.length, 2);
    assert.equal(commit.state.windows[0].to, started);
    assert.equal(commit.state.windows[1].from, t.spec.input.query.from);
    assert.equal(commit.state.windows[0].from, commit.state.windows[1].to);
    const smaller = pageCommit(
        { ...t, state: commit.state },
        list([]),
        meta,
        new URL("https://api.redbark.com/v2/transactions"),
        started,
    );
    assert.equal(smaller.complete, false);
    assert.equal(smaller.state.windows.length, 1);
    const final = pageCommit(
        { ...t, state: smaller.state },
        list([]),
        meta,
        new URL("https://api.redbark.com/v2/transactions"),
        started,
    );
    assert.equal(final.complete, true);
    assert.throws(
        () => splitWindow({ from: started, to: started }),
        code("unsplittable_truncated_window"),
    );
});

test("cross-account responses and unknown schemas cannot enter the cache", () => {
    const t = transactionTask();
    assert.throws(
        () =>
            pageCommit(
                t,
                list([{ ...transaction, account: "acct_other" }]),
                meta,
                new URL("https://api.redbark.com/v2/transactions"),
                started,
            ),
        code("response_account_mismatch"),
    );
    assert.throws(
        () =>
            pageCommit(
                t,
                list([{ ...transaction, object: "unknown" }]),
                meta,
                new URL("https://api.redbark.com/v2/transactions"),
                started,
            ),
        code("unexpected_resource_type"),
    );
    assert.throws(
        () =>
            pageCommit(
                t,
                { object: "list" },
                meta,
                new URL("https://api.redbark.com/v2/transactions"),
                started,
            ),
        code("invalid_list_envelope"),
    );
});

test("pagination rejects loops and malicious URL boundaries", () => {
    const expected = new URL("https://api.redbark.com/v2/transactions");
    for (const url of [
        "https://evil.test/v2/transactions?page=x",
        "http://api.redbark.com/v2/transactions?page=x",
        "https://api.redbark.com/v2/api_keys?page=x",
        "https://x:y@api.redbark.com/v2/transactions?page=x",
        "?page=x#frag",
    ])
        assert.throws(() => nextToken(url, expected));
    const t = transactionTask();
    t.state.page = "same";
    assert.throws(
        () => pageCommit(t, list([], "?page=same"), meta, expected, started),
        code("pagination_loop"),
    );
});

test("cache IDs preserve scope and composite identities; nested secrets are redacted", () => {
    const spec = job("list_provider_categories", {}, "provider_category");
    const result = pageCommit(
        task(spec),
        list([{ object: "provider_category", provider: "cdr", key: "a" }]),
        meta,
        new URL("https://api.redbark.com/v2/provider_categories"),
        started,
    );
    assert.equal(result.records[0].id, '["cdr","a"]');
    assert.deepEqual(
        sanitize({
            data: {
                secret: "hidden",
                signing_secret: "hidden",
                access_token: "hidden",
                metadata: { name: "safe" },
            },
        }),
        {
            data: {
                secret: null,
                signing_secret: null,
                access_token: null,
                metadata: { name: "safe" },
            },
        },
    );
});

test("unavailable balances cannot replace the last successful cache value", () => {
    const spec = job(
        "get_account_balance",
        { path: { account: "acct_a" } },
        "balance",
        "acct_a",
        false,
    );
    assert.throws(
        () =>
            pageCommit(
                task(spec),
                {
                    object: "balance",
                    account: "acct_a",
                    freshness: "unavailable",
                },
                meta,
                new URL("https://api.redbark.com/v2/accounts/acct_a/balance"),
                started,
            ),
        code("balance_unavailable"),
    );
});

function harness(specs, clientOverrides = {}, overrides = {}) {
    const queue = specs.map((spec, i) => ({ ...task(spec), id: `task_${i}` }));
    const calls = [];
    const controller = new AbortController();
    const store = {
        async call(action, data = {}) {
            calls.push({ action, data });
            if (action === "acquire") return { acquired: true };
            if (action === "next")
                return queue[0]
                    ? { task: structuredClone(queue[0]), started_at: started }
                    : {};
            if (action === "commit") {
                const head = queue[0];
                head.state = data.state;
                head.revision++;
                if (data.complete) queue.shift();
                return {};
            }
            if (action === "fail") {
                queue.shift();
                return { status: data.skip ? "skipped" : "failed" };
            }
            if (action === "finish") return { status: "succeeded" };
            return {};
        },
    };
    const client = {
        getMe: async () => profile,
        requestWithResponse: async () => ({ data: list([]), metadata: meta }),
        ...clientOverrides,
    };
    return {
        calls,
        queue,
        controller,
        options: {
            store,
            client,
            baseUrl: "https://api.redbark.com/v2",
            enqueue: true,
            signal: controller.signal,
            pause: async () => {},
            ...overrides,
        },
    };
}

test("worker commits progress and releases its lease", async () => {
    const h = harness([roots()[0]]);
    assert.equal((await consume(h.options)).status, "succeeded");
    assert.deepEqual(
        h.calls.map((c) => c.action),
        ["acquire", "enqueue", "next", "commit", "next", "finish", "release"],
    );
});

test("drain never enqueues, overlapping invocations never fetch", async () => {
    const h = harness([], {}, { enqueue: false });
    await consume(h.options);
    assert.equal(
        h.calls.some((c) => c.action === "enqueue"),
        false,
    );
    const busy = await consume({
        ...h.options,
        store: { call: async () => ({ acquired: false }) },
        client: { getMe: () => assert.fail() },
    });
    assert.equal(busy.status, "busy");
});

test("missing scopes preserve cached data and are recorded explicitly", async () => {
    const h = harness([roots().find((j) => j.kind === "api_key")], {
        getMe: async () => ({ ...profile, key: { scopes: ["data:read"] } }),
        requestWithResponse: () => assert.fail(),
    });
    await consume(h.options);
    assert.equal(
        h.calls.find((c) => c.action === "fail").data.code,
        "scope_unavailable",
    );
    assert.equal(
        h.calls.some((c) => c.action === "commit"),
        false,
    );
});

test("API failures become durable retries with Retry-After and request IDs", async () => {
    const failure = new RedbarkApiError(
        { ...meta, status: 429, retryAfterMs: 120000 },
        null,
    );
    const h = harness([roots()[0]], {
        requestWithResponse: async () => {
            throw failure;
        },
    });
    await consume(h.options);
    const failed = h.calls.find((c) => c.action === "fail").data;
    assert.equal(failed.retry, true);
    assert.equal(failed.delay_seconds, 120);
    assert.equal(failed.request_id, "req_test");
});

test("ambiguous database commit ends worker without marking a saved page failed", async () => {
    const h = harness([roots()[0]]);
    const original = h.options.store.call;
    h.options.store.call = async (action, data) => {
        if (action === "commit")
            throw new ConsumerError("database_operation_failed");
        return original(action, data);
    };
    await assert.rejects(consume(h.options), code("database_operation_failed"));
    assert.equal(
        h.calls.some((c) => c.action === "fail"),
        false,
    );
    assert.equal(h.calls.at(-1).action, "release");
});

test("deadline abort leaves page pending and releases lease", async () => {
    const h = harness([roots()[0]]);
    h.options.client.requestWithResponse = async () => {
        h.controller.abort();
        throw new Error("abort");
    };
    assert.equal((await consume(h.options)).status, "pending");
    assert.equal(
        h.calls.some((c) => c.action === "commit" || c.action === "fail"),
        false,
    );
    assert.equal(h.calls.at(-1).action, "release");
});

test("rate pacing applies between requests of each tier", async () => {
    const delays = [];
    const h = harness(
        [roots()[0], roots()[1]],
        {},
        { now: () => 0, pause: async (ms) => delays.push(ms) },
    );
    await consume(h.options);
    assert.deepEqual(delays, [1100]);
});

test("cron authentication fails closed without invoking any clients", async () => {
    let runs = 0;
    const deps = {
        secret: "a-secure-cron-secret",
        run: async () => {
            runs++;
            return {};
        },
        report: () => {},
    };
    assert.equal(
        (
            await handle(
                new Request("https://local/?secret=a-secure-cron-secret"),
                true,
                deps,
            )
        ).status,
        401,
    );
    assert.equal(
        (
            await handle(
                new Request("https://local/", {
                    headers: { authorization: "Bearer wrong" },
                }),
                true,
                deps,
            )
        ).status,
        401,
    );
    assert.equal(
        (
            await handle(new Request("https://local/"), true, {
                ...deps,
                secret: undefined,
            })
        ).status,
        503,
    );
    assert.equal(runs, 0);
});

test("cron exposes safe aggregate status with no-store and logs failures", async () => {
    const request = new Request("https://local/", {
        headers: { authorization: "Bearer a-secure-cron-secret" },
    });
    const reports = [];
    const deps = {
        secret: "a-secure-cron-secret",
        run: async () => ({ status: "pending", pages: 10 }),
        report: (e) => reports.push(e),
    };
    const pending = await handle(request, true, deps);
    assert.equal(pending.status, 202);
    assert.equal(pending.headers.get("Cache-Control"), "no-store");
    const failed = await handle(request, false, {
        ...deps,
        run: async () => {
            throw new Error("sensitive details");
        },
    });
    assert.equal(failed.status, 503);
    assert.equal((await failed.text()).includes("sensitive"), false);
    assert.equal(reports.length, 1);
});
