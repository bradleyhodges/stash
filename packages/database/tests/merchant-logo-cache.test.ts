import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";

import { createMerchantLogoReader } from "../merchants/logo-cache";

const logo = (expiresAt = Date.now() + 120_000) => ({
    content: `\\x${"ab".repeat(24)}`,
    content_type: "image/png",
    sha512: "a".repeat(128),
    expires_at: new Date(expiresAt).toISOString(),
});

function fixture() {
    let calls = 0;
    let value: ReturnType<typeof logo> | null = logo();
    let failed = false;
    const client = {
        options: { parsers: {}, serializers: {} },
        unsafe(statement: string, parameters: unknown[]) {
            assert.match(statement, /from stash.merchant_logo/);
            assert.equal(typeof parameters[0], "string");
            calls++;
            const result = Promise.resolve().then(() => {
                if (failed) throw new Error("private detail");

                return value ? [{ data: value }] : [];
            });

            return Object.assign(result, { cancel() {} });
        },
    } as unknown as postgres.Sql;
    const db = drizzle({ client });

    return {
        read: createMerchantLogoReader(db),
        calls: () => calls,
        replace: (next: typeof value) => {
            value = next;
        },
        fail: (next: boolean) => {
            failed = next;
        },
    };
}

test("reuses logo bytes and coalesces simultaneous cold reads", async () => {
    const source = fixture();
    const values = await Promise.all(
        Array.from({ length: 8 }, () => source.read("merchant")),
    );
    assert.ok(values.every((value) => value?.sha512 === "a".repeat(128)));
    await source.read("merchant");
    assert.equal(source.calls(), 1);
});

test("cache expires and refreshed artwork is read without a process restart", async () => {
    const start = Date.now();
    const clock = mock.method(Date, "now", () => start);
    try {
        const source = fixture();
        await source.read("merchant");
        source.replace({ ...logo(), sha512: "b".repeat(128) });
        clock.mock.mockImplementation(() => start + 60_001);
        assert.equal((await source.read("merchant"))?.sha512, "b".repeat(128));
        assert.equal(source.calls(), 2);
    } finally {
        clock.mock.restore();
    }
});

test("source expiry is enforced even while the cache entry is fresh", async () => {
    const start = Date.now();
    const clock = mock.method(Date, "now", () => start);
    try {
        const source = fixture();
        source.replace(logo(start + 500));
        assert.ok(await source.read("merchant"));
        clock.mock.mockImplementation(() => start + 501);
        assert.equal(await source.read("merchant"), null);
    } finally {
        clock.mock.restore();
    }
});

test("missing and failed reads do not poison later successful requests", async () => {
    const source = fixture();
    source.replace(null);
    assert.equal(await source.read("merchant"), null);
    source.fail(true);
    await assert.rejects(source.read("merchant"), {
        message: "merchant_logo_failed",
    });
    source.fail(false);
    source.replace(logo());
    assert.ok(await source.read("merchant"));
    assert.equal(source.calls(), 3);
});

test("separate database clients cannot reuse each other's artwork", async () => {
    const first = fixture();
    const second = fixture();
    second.replace({ ...logo(), sha512: "b".repeat(128) });
    assert.equal((await first.read("merchant"))?.sha512, "a".repeat(128));
    assert.equal((await second.read("merchant"))?.sha512, "b".repeat(128));
});

test("bounded storage evicts older artwork and oversized values are not retained", async () => {
    const source = fixture();
    for (let index = 0; index < 33; index++)
        await source.read(`merchant-${index}`);
    await source.read("merchant-0");
    assert.equal(source.calls(), 34);
    source.replace({ ...logo(), content: "x".repeat(524_291) });
    await source.read("oversized");
    await source.read("oversized");
    assert.equal(source.calls(), 36);
});
