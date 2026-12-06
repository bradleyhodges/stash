import assert from "node:assert/strict";
import { test } from "node:test";

import { merchantCommandSchema } from "@repo/shared/merchants/schemas";

test("shared artwork can retain its shorter cache age without extending existing provider limits", () => {
    const input = {
        action: "logo",
        id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
        base64: Buffer.alloc(20).toString("base64"),
        content_type: "image/webp",
        sha512: "a".repeat(128),
        domain: "example.com",
    };
    const parsed = merchantCommandSchema.parse({
        ...input,
        cache_seconds: 300,
    });
    assert.equal(parsed.action === "logo" && parsed.cache_seconds, 300);
    const legacy = merchantCommandSchema.parse(input);
    assert.equal(legacy.action === "logo" && legacy.cache_seconds, 2592000);
    for (const cache_seconds of [-1, 0, 2592001])
        assert.equal(
            merchantCommandSchema.safeParse({ ...input, cache_seconds })
                .success,
            false,
        );
});
