import assert from "node:assert/strict";
import { test } from "node:test";
import { createStore } from "../../app/cron/redbark/consumer/_lib/store.ts";

test("ambiguous database transport failures are never retried as upstream failures", async () => {
    let calls = 0;
    await assert.rejects(
        createStore("owner", async () => {
            calls++;
            throw new Error("sensitive transport details");
        }).call("commit"),
        (error) => {
            assert.equal(error.code, "database_operation_failed");
            assert.doesNotMatch(error.message, /sensitive/);
            return true;
        },
    );
    assert.equal(calls, 1);
});
test("revision failures remain distinguishable without leaking SQL details", async () => {
    await assert.rejects(
        createStore("owner", async () => {
            throw new Error("lease_or_revision_lost");
        }).call("commit"),
        { code: "lease_or_revision_lost" },
    );
});
