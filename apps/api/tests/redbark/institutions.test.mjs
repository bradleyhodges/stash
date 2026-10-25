import assert from "node:assert/strict";
import { test } from "node:test";
import { pageCommit } from "../../app/cron/redbark/consumer/_lib/page.ts";
import { job } from "../../app/cron/redbark/consumer/_lib/planner.ts";

test("identical institution IDs from different providers remain distinct", () => {
    const result = pageCommit(
        {
            spec: job("list_institutions", {}, "institution"),
            state: {},
            pages: 0,
        },
        {
            object: "list",
            next_page_url: null,
            data: [
                { object: "institution", id: "same-id", provider: "fiskil" },
                { object: "institution", id: "same-id", provider: "snaptrade" },
            ],
        },
        { truncated: false },
        new URL("https://api.redbark.com/v2/institutions"),
        "2026-10-08T00:00:00Z",
    );
    assert.deepEqual(
        result.records.map((row) => row.id),
        ['["fiskil","same-id"]', '["snaptrade","same-id"]'],
    );
});
