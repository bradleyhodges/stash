import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
    createLogoService,
    merchantNameHash,
} from "../../src/services/logos/service.js";

const image = Buffer.from(
    "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA",
    "base64",
);
const etag = `"${createHash("sha256").update(image).digest("hex")}"`;
const raster = () =>
    new Response(image, {
        headers: {
            "content-type": "image/webp",
            etag,
            "cache-control": "public, max-age=60",
        },
    });
const signal = () => new AbortController().signal;
function fixture(
    overrides: Partial<Parameters<typeof createLogoService>[0]> = {},
) {
    const calls: { url: string; init?: RequestInit }[] = [];
    const issues: string[] = [];
    const service = createLogoService({
        enabled: async () => true,
        isPro: async () => false,
        fetch: async (url, init) => {
            calls.push({ url: String(url), init });

            return raster();
        },
        report: (code) => {
            issues.push(code);
        },
        ...overrides,
    });

    return { service, calls, issues };
}
test("merchant hash follows v1 NFKC whitespace and case normalization", () => {
    assert.equal(
        merchantNameHash("  ＡＣＭＥ\t Shop  "),
        createHash("sha256")
            .update("stash-merchant-name:v1\0acme shop")
            .digest("hex"),
    );
    assert.equal(merchantNameHash("   "), null);
});
test("domainless merchant lookup sends only the v1 hash and never caches ambiguous aliases", async () => {
    const { service, calls } = fixture();
    assert.ok(
        await service.merchant({ domain: null, brand: "Acme Shop" }, signal()),
    );
    assert.ok(
        await service.merchant({ domain: null, brand: "Acme Shop" }, signal()),
    );
    assert.equal(calls.length, 2);
    assert.equal(
        calls[0]?.url,
        `https://brandimage.usestash.net/v1/logo?merchantHash=${merchantNameHash("Acme Shop")}`,
    );
    assert.equal(JSON.stringify(calls).includes("Acme"), false);
    await service.close();
});
test("opt-out blocks lookup and contributions even with an existing memory hit", async () => {
    let enabled = true;
    const { service, calls } = fixture({ enabled: async () => enabled });
    assert.deepEqual(
        (await service.lookup("example.com", signal()))?.bytes,
        image,
    );
    enabled = false;
    assert.equal(await service.lookup("example.com", signal()), null);
    await service.contribute(
        {
            domain: "example.com",
            provider: "brandfetch",
            brand: "Private brand",
        },
        signal(),
    );
    assert.equal(calls.length, 1);
    await service.close();
});
test("contribution body contains only contract identity and never raw names or credentials", async () => {
    const { service, calls } = fixture({
        fetch: async (url, init) => {
            calls.push({ url: String(url), init });

            return Response.json({ apiVersion: "1", status: "stored" });
        },
    });
    await service.contribute(
        { domain: "EXAMPLE.com", provider: "brandfetch", brand: "ACME Shop" },
        signal(),
    );
    assert.equal(calls[0]?.url, "https://ingest.usestash.net/v1/logos");
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
        apiVersion: "1",
        domain: "example.com",
        provider: "brandfetch",
        merchantHash: merchantNameHash("ACME Shop"),
    });
    assert.equal(calls[0]?.init?.redirect, "error");
    assert.equal(
        new Headers(calls[0]?.init?.headers).has("authorization"),
        false,
    );
    await service.close();
});
test("confirmed Pro and unknown licensing state never contribute; lookups still work", async () => {
    for (const isPro of [
        async () => true,
        async () => {
            throw new Error("secret license");
        },
    ]) {
        const { service, calls, issues } = fixture({ isPro });
        await service.contribute(
            { domain: "example.com", provider: "iconhorse" },
            signal(),
        );
        assert.equal(calls.length, 0);
        assert.ok(await service.lookup("example.com", signal()));
        assert.equal(JSON.stringify(issues).includes("secret"), false);
        await service.close();
    }
});
test("lookup is deduplicated, bounded by remote cache age and never serves expired bytes", async () => {
    let now = 0;
    const { service, calls } = fixture({ clock: () => now });
    const results = await Promise.all(
        Array.from({ length: 20 }, () =>
            service.lookup("example.com", signal()),
        ),
    );
    assert.ok(results.every(Boolean));
    assert.equal(calls.length, 1);
    now = 59_999;
    assert.equal(
        (await service.lookup("example.com", signal()))?.cacheSeconds,
        1,
    );
    assert.equal(calls.length, 1);
    now = 60_001;
    await service.lookup("example.com", signal());
    assert.equal(calls.length, 2);
    await service.close();
});
test("contribution budgets bound expensive work across distinct domains", async () => {
    let count = 0;
    const { service, issues } = fixture({
        fetch: async () => {
            count++;

            return Response.json({ apiVersion: "1", status: "stored" });
        },
    });
    for (let index = 0; index < 30; index++)
        await service.contribute(
            { domain: `domain${index}.com`, provider: "iconhorse" },
            signal(),
        );
    assert.equal(count, 10);
    assert.ok(issues.includes("rate_limited"));
    await service.close();
});
test("transient contributions retry only after bounded Retry-After, never immediately", async () => {
    let now = 0;
    let count = 0;
    const { service } = fixture({
        clock: () => now,
        fetch: async () => {
            count++;

            return Response.json(
                { apiVersion: "1", error: "provider_unavailable" },
                { status: 503, headers: { "retry-after": "60" } },
            );
        },
    });
    const identity = { domain: "example.com", provider: "iconhorse" as const };
    await service.contribute(identity, signal());
    await service.contribute(identity, signal());
    assert.equal(count, 1);
    now = 60_001;
    await service.contribute(identity, signal());
    assert.equal(count, 2);
    await service.close();
});
test("invalid hostnames, URLs, IPs and traversal never produce network calls", async () => {
    const { service, calls } = fixture();
    for (const domain of [
        "http://example.com",
        "127.0.0.1",
        "[::1]",
        "example.com:80",
        "example.com/../x",
        "example.com%2f",
        "example.local",
        "example.com.",
        "user@example.com",
    ]) {
        assert.equal(await service.lookup(domain, signal()), null);
        await service.contribute({ domain, provider: "iconhorse" }, signal());
    }
    assert.equal(calls.length, 0);
    await service.close();
});
test("non-images, oversized bodies and wrong ETags do not reach the browser", async () => {
    for (const response of [
        new Response("<svg/>", {
            headers: { "content-type": "image/webp", etag },
        }),
        new Response(Buffer.alloc(65537), {
            headers: { "content-type": "image/webp", etag },
        }),
        new Response(image, {
            headers: { "content-type": "image/webp", etag: '"wrong"' },
        }),
    ]) {
        const { service, issues } = fixture({ fetch: async () => response });
        assert.equal(await service.lookup("example.com", signal()), null);
        assert.deepEqual(issues, ["invalid_response"]);
        await service.close();
    }
});
test("timeout and shutdown cancel network work and expose only fixed issue codes", async () => {
    const fetcher: typeof fetch = async (_url, init) =>
        new Promise((_resolve, reject) => {
            init?.signal?.addEventListener(
                "abort",
                () => reject(new Error("secret transport token")),
                { once: true },
            );
        });
    const { service, issues } = fixture({ fetch: fetcher, timeoutMs: 20 });
    assert.equal(await service.lookup("example.com", signal()), null);
    assert.deepEqual(issues, ["unavailable"]);
    const pending = service.lookup("other.com", signal());
    await new Promise((resolve) => setTimeout(resolve, 1));
    await service.close();
    assert.equal(await pending, null);
    assert.equal(JSON.stringify(issues).includes("secret"), false);
});
test("website miss contributes only domain and rechecks the cache after successful ingest", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const { service } = fixture({
        fetch: async (url, init) => {
            calls.push({ url: String(url), init });
            if (calls.length === 1) return new Response(null, { status: 404 });

            return calls.length === 2
                ? Response.json({ apiVersion: "1", status: "stored" })
                : raster();
        },
    });
    assert.deepEqual(
        (await service.website("example.com", signal()))?.bytes,
        image,
    );
    assert.equal(calls.length, 3);
    assert.deepEqual(JSON.parse(String(calls[1]?.init?.body)), {
        apiVersion: "1",
        domain: "example.com",
        provider: "iconhorse",
    });
    await service.close();
});
