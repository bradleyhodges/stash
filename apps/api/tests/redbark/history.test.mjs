import assert from "node:assert/strict";
import { test } from "node:test";
import { providerDate } from "../../app/cron/redbark/consumer/_lib/dates.ts";
import { requestInput } from "../../app/cron/redbark/consumer/_lib/page.ts";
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

test("database cycle timestamps become valid provider dates for every account feed", () => {
    const planned = children(
        job("list_accounts", {}, "account_item"),
        [
            { id: "bank", category: "banking", provider: "fiskil" },
            { id: "docs", category: "banking", provider: "documents" },
            { id: "broker", category: "brokerage", provider: "snaptrade" },
        ],
        "2026-10-09 15:13:24.896621+00",
    );
    for (const item of planned.filter((item) =>
        ["transaction", "trade"].includes(item.kind),
    )) {
        assert.equal(item.input.query.to, "2026-10-09T15:13:24.896Z");
    }
});

test("persisted retries and split windows normalise timestamps without mutating checkpoints", () => {
    const task = {
        spec: job(
            "list_transactions",
            { query: { from: "2026-10-01", to: "2026-10-09 15:13:24+00" } },
            "transaction",
        ),
        state: { page: "cursor" },
    };
    assert.equal(requestInput(task).query.to, "2026-10-09T15:13:24.000Z");
    task.state.windows = [
        { from: "2026-10-08 18:00:00+08", to: "2026-10-09 15:13:24+00" },
    ];
    assert.deepEqual(requestInput(task).query, {
        from: "2026-10-08T10:00:00.000Z",
        to: "2026-10-09T15:13:24.000Z",
        page: "cursor",
    });
    assert.equal(task.state.windows[0].from, "2026-10-08 18:00:00+08");
    assert.throws(() => providerDate("not a date"), /invalid_history_date/);
    assert.throws(
        () => providerDate("2026-10-09 15:13:24"),
        /invalid_history_date/,
    );
});
