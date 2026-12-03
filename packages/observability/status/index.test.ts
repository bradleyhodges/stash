import assert from "node:assert/strict";
import { test } from "node:test";

import { monitorHealth } from "./index";

test("monitor status includes every page on the documented provider endpoint", async () => {
    const pages: string[] = [];
    const result = await monitorHealth("test-key", async (input, init) => {
        const url = new URL(String(input));
        assert.equal(url.origin, "https://incidents.betterstack.com");
        assert.equal(url.pathname, "/api/v2/monitors");
        assert.equal(
            new Headers(init?.headers).get("authorization"),
            "Bearer test-key",
        );
        const page = url.searchParams.get("page") ?? "";
        pages.push(page);

        return Response.json({
            data: [{ attributes: { status: page === "1" ? "up" : "down" } }],
            pagination: {
                next:
                    page === "1"
                        ? "https://incidents.betterstack.com/api/v2/monitors?page=2"
                        : null,
            },
        });
    });

    assert.equal(result, "partial");
    assert.deepEqual(pages, ["1", "2"]);
});

test("empty or malformed monitor data cannot report healthy", async () => {
    for (const data of [[], [{ attributes: {} }]])
        await assert.rejects(
            monitorHealth("test-key", async () =>
                Response.json({ data, pagination: { next: null } }),
            ),
        );
});
