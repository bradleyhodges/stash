import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../../app/cron/redbark/consumer/_lib/store.ts";

test("ambiguous database transport failures are never retried as upstream failures", async () => {
    const db = {
        rpc: () => ({
            abortSignal: async () => {
                throw new Error("sensitive transport details");
            },
        }),
    };
    await assert.rejects(createStore(db, "owner").call("commit"), (error) => {
        assert.equal(error.code, "database_operation_failed");
        assert.doesNotMatch(error.message, /sensitive/);
        return true;
    });
});

test("database revision failures remain distinguishable without leaking SQL details", async () => {
    const db = {
        rpc: () => ({
            abortSignal: async () => ({
                error: { code: "55000", message: "private" },
            }),
        }),
    };
    await assert.rejects(createStore(db, "owner").call("commit"), {
        code: "lease_or_revision_lost",
    });
});
