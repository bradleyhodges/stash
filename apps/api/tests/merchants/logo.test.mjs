import assert from "node:assert/strict";
import { test } from "node:test";
import { merchantLogoResponse } from "../../../web/lib/merchant-logo-response.ts";

const id = "11111111-1111-4111-8111-111111111111";
const content = Buffer.from("RIFF0000WEBPtest");
const logo = {
    content: `\\x${content.toString("hex")}`,
    content_type: "image/webp",
    sha256: "a".repeat(64),
};
test("private logo requires login before looking up data", async () => {
    const response = await merchantLogoResponse(
        new Request("https://stash.test/logo"),
        id,
        {
            userId: async () => null,
            ownsMerchant: async () => assert.fail(),
            load: async () => assert.fail(),
        },
    );
    assert.equal(response.status, 401);
});
test("another user's logo and conditional requests are denied", async () => {
    const response = await merchantLogoResponse(
        new Request("https://stash.test/logo", {
            headers: { "if-none-match": `"${logo.sha256}"` },
        }),
        id,
        {
            userId: async () => "user-a",
            ownsMerchant: async (user, merchant) => {
                assert.equal(user, "user-a");
                assert.equal(merchant, id);
                return false;
            },
            load: async () => assert.fail(),
        },
    );
    assert.equal(response.status, 404);
});
test("image bytes round-trip with private caching and ETag revalidation", async () => {
    const access = {
        userId: async () => "user",
        ownsMerchant: async () => true,
        load: async () => logo,
    };
    const response = await merchantLogoResponse(
        new Request("https://stash.test/logo"),
        id,
        access,
    );
    assert.equal(response.headers.get("cache-control"), "private, no-cache");
    assert.equal(response.headers.get("vary"), "Cookie");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), content);
    const revalidated = await merchantLogoResponse(
        new Request("https://stash.test/logo", {
            headers: { "if-none-match": response.headers.get("etag") },
        }),
        id,
        access,
    );
    assert.equal(revalidated.status, 304);
});
test("invalid ids cannot reach the database and corrupt bytes are rejected", async () => {
    assert.equal(
        (
            await merchantLogoResponse(
                new Request("https://stash.test/logo"),
                "bad",
                {
                    userId: async () => "user",
                    ownsMerchant: async () => assert.fail(),
                    load: async () => assert.fail(),
                },
            )
        ).status,
        404,
    );
    await assert.rejects(
        merchantLogoResponse(new Request("https://stash.test/logo"), id, {
            userId: async () => "user",
            ownsMerchant: async () => true,
            load: async () => ({ ...logo, content: "bad" }),
        }),
        /invalid_logo/,
    );
});
