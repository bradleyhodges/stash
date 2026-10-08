import assert from "node:assert/strict";
import { test } from "node:test";
import { children, job } from "../../app/cron/redbark/consumer/_lib/planner.ts";

for (const started of [
    "2026-10-08T08:02:15.818Z",
    "2024-02-29T23:59:59.999Z",
    "2027-03-01T00:00:00Z",
]) {
    test(`banking history stays inside the API's fixed-day horizon at ${started}`, () => {
        const planned = children(
            job("list_accounts", {}, "account_item"),
            [{ id: "acct_test", category: "banking", provider: "fiskil" }],
            started,
        ).find((item) => item.operation === "list_transactions");
        const ageDays =
            (Date.parse(started) - Date.parse(planned.input.query.from)) /
            86_400_000;
        assert.equal(
            ageDays,
            7 * 365 - 1,
            "calendar years include leap days and trigger from_too_old",
        );
        assert.equal(planned.input.query.to, started);
    });
}

test("document history remains unrestricted", () => {
    const planned = children(
        job("list_accounts", {}, "account_item"),
        [{ id: "acct_document", category: "banking", provider: "documents" }],
        "2026-10-08T00:00:00Z",
    ).find((item) => item.operation === "list_transactions");
    assert.equal(planned.input.query.from, "0001-01-01");
});
