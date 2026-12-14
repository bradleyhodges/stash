import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";

import { z } from "zod/v4";

const runId = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const context = () => ({ runId, signal: new AbortController().signal });
const moduleUrl = (path) =>
    new URL(`../../../../../packages/${path}`, import.meta.url);
let redbarkOwners;
let merchantOwners;
mock.module(moduleUrl("database/instance-config/index.ts"), {
    exports: {
        getInstanceConfig: async () => ({
            redbark_api_key: "fixture-key",
            is_network_api_request_timeout_secs: 10,
        }),
    },
});
mock.module(moduleUrl("network/index.ts"), {
    exports: {
        configuredFetch: async () =>
            assert.fail("An empty queue must not contact providers"),
    },
});
mock.module(moduleUrl("database/transaction.ts"), {
    exports: {
        inTransaction: async (work) =>
            work(async (strings, owner) => {
                if (
                    /from stash\.merchant_correction(?: c)?\s+where (?:c\.)?needs_backfill/.test(
                        strings.join("?"),
                    )
                )
                    return [];

                assert.match(
                    strings.join("?"),
                    /insert into stash.redbark_consumer_lease/,
                );
                redbarkOwners.push(owner);

                return [];
            }),
    },
});
mock.module(moduleUrl("database/merchants/rules.ts"), {
    exports: {
        applyMerchantRules: async () => ({
            processed: 0,
            matched: 0,
            ambiguous: 0,
            remaining: false,
        }),
        merchantRulesReady: async () => true,
    },
});
mock.module(moduleUrl("database/merchants/claim.ts"), {
    exports: {
        claimMerchant: async (_sql, owner) => {
            merchantOwners.push(owner);

            return null;
        },
        prepareBackfill: async () => {},
    },
});
mock.module(moduleUrl("database/merchants/cooldowns.ts"), {
    exports: { merchantCooldowns: async () => [] },
});

const { redbarkCommand } = await import("@repo/database/redbark/commands");
const { merchantCommand } = await import("@repo/database/merchants/write");
const { runRedbark } = await import("../../../src/jobs/redbark/adapter.ts");
const { runMerchants } = await import("../../../src/jobs/merchants/adapter.ts");
beforeEach(() => {
    redbarkOwners = [];
    merchantOwners = [];
});
after(() => mock.reset());

test("existing domain command boundaries reject scheduler ULIDs as lease owners", () => {
    assert.throws(() => redbarkCommand(runId, "acquire"), z.ZodError);
    assert.throws(
        () => merchantCommand(runId, "match_rules", { limit: 200 }),
        z.ZodError,
    );
});

test("Redbark uses fresh UUID lease identities with real command validation for ULID runs", async () => {
    assert.equal((await runRedbark(false, context())).status, "busy");
    assert.equal((await runRedbark(false, context())).status, "busy");
    assert.equal(redbarkOwners.length, 2);
    assert.equal(new Set(redbarkOwners).size, 2);
    for (const owner of redbarkOwners)
        assert.equal(z.uuid().parse(owner), owner);
});

test("merchant runs pass real command validation and reuse one fresh UUID per invocation", async () => {
    assert.equal((await runMerchants(context())).status, "completed");
    assert.equal((await runMerchants(context())).status, "completed");
    assert.equal(merchantOwners.length, 6);
    assert.equal(new Set(merchantOwners.slice(0, 3)).size, 1);
    assert.equal(new Set(merchantOwners.slice(3)).size, 1);
    assert.equal(new Set(merchantOwners).size, 2);
    for (const owner of merchantOwners)
        assert.equal(z.uuid().parse(owner), owner);
});
