import assert from "node:assert/strict";
import { test } from "node:test";

import { metadata } from "../http.ts";

test("exposes provider truncation instead of implying a complete scan", () => {
    assert.equal(
        metadata(
            new Response("{}", { headers: { "X-Redbark-Truncated": "true" } }),
        ).truncated,
        true,
    );
    assert.equal(metadata(new Response("{}")).truncated, false);
});
