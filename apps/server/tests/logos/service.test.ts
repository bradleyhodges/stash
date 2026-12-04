import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

import {
    createLogoService,
    type LogoServiceOptions,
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
test("merchant hashes use SHA-512 by default and recognize the earlier format", () => {
    assert.equal(
        merchantNameHash("  ＡＣＭＥ\t Shop  "),
        createHash("sha512")
            .update("stash-merchant-name:v2\0acme shop")
            .digest("hex"),
    );
    assert.equal(
        merchantNameHash("  ＡＣＭＥ\t Shop  ", 1),
        createHash("sha256")
            .update("stash-merchant-name:v1\0acme shop")
            .digest("hex"),
    );
    assert.equal(merchantNameHash("   "), null);
});

test("uses a valid SHA-512 representation digest or the older worker ETag", async () => {
    const digest = createHash("sha512").update(image).digest();
    const baseline = fixture();
    assert.equal(
        (await baseline.service.lookup("example.com", signal()))?.sha512,
        digest.toString("hex"),
    );
    assert.equal(
        new Headers(baseline.calls[0]?.init?.headers).get(
            "X-Stash-Logo-Validator",
        ),
        "sha512",
    );
    assert.equal(baseline.calls.length, 1);
    await baseline.service.close();

    const current = fixture({
        fetch: async () => {
            const response = raster();
            response.headers.delete("etag");
            response.headers.set(
                "repr-digest",
                `sha-512=:${digest.toString("base64")}:`,
            );

            return response;
        },
    });
    assert.equal(
        (await current.service.lookup("example.com", signal()))?.sha512,
        digest.toString("hex"),
    );
    await current.service.close();
});

test("requires a SHA-512 ETag and representation digest after the Worker selects SHA-512", async () => {
    const digest = createHash("sha512").update(image).digest();
    const currentTag = `"${digest.toString("hex")}"`;
    const representation = `sha-512=:${digest.toString("base64")}:`;
    for (const [tag, repr, accepted] of [
        [currentTag, representation, true],
        [etag, representation, false],
        [etag, null, false],
        [currentTag, null, false],
    ] as const) {
        const { service, issues } = fixture({
            fetch: async () => {
                const response = raster();
                response.headers.set("X-Stash-Logo-Validator", "sha512");
                response.headers.set("ETag", tag);
                if (repr) response.headers.set("Repr-Digest", repr);

                return response;
            },
        });
        const logo = await service.lookup("example.com", signal());
        assert.equal(
            logo?.sha512 ?? null,
            accepted ? digest.toString("hex") : null,
        );
        assert.deepEqual(issues, accepted ? [] : ["invalid_response"]);
        await service.close();
    }
});

test("rejects a malformed or mismatched SHA-512 digest even with a valid older ETag", async () => {
    for (const value of [
        "invalid",
        `sha-512=:${Buffer.alloc(64).toString("base64")}:`,
    ]) {
        const { service, issues } = fixture({
            fetch: async () => {
                const response = raster();
                response.headers.set("repr-digest", value);

                return response;
            },
        });
        assert.equal(await service.lookup("example.com", signal()), null);
        assert.deepEqual(issues, ["invalid_response"]);
        await service.close();
    }
});

test("logo diagnostics preserve configuration and network failures without changing fallbacks", async () => {
    for (const stage of ["configuration", "request"] as const) {
        const error = new Error("Logo dependency failed", {
            cause: Object.assign(new Error("DNS lookup failed"), {
                code: "ENOTFOUND",
            }),
        });
        const reports: Parameters<NonNullable<LogoServiceOptions["report"]>>[] =
            [];
        const { service } = fixture({
            enabled: async () => {
                if (stage === "configuration") throw error;
                return true;
            },
            fetch: async () => {
                throw error;
            },
            report: (...args) => {
                reports.push(args);
            },
        });
        assert.equal(await service.lookup("example.com", signal()), null);
        assert.equal(reports[0]?.[1], error);
        assert.equal(reports[0]?.[2]?.stage, stage);
        await service.close();
    }
});
test("domainless merchant lookup sends only the SHA-512 hash and keeps aliases uncached", async () => {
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
test("domainless merchant lookup tries the older alias after a Worker miss or unsupported hash", async () => {
    const brand = "Acme Shop";
    for (const status of [404, 400, 503]) {
        const hashes: (string | null)[] = [];
        const { service } = fixture({
            fetch: async (url) => {
                const hash = new URL(String(url)).searchParams.get(
                    "merchantHash",
                );
                hashes.push(hash);

                return hash?.length === 128
                    ? new Response(null, {
                          status,
                          headers: { "X-Stash-Api-Version": "1" },
                      })
                    : raster();
            },
        });
        const logo = await service.merchant({ domain: null, brand }, signal());
        if (status === 503) {
            assert.equal(logo, null);
            assert.deepEqual(hashes, [merchantNameHash(brand)]);
        } else {
            assert.deepEqual(logo?.bytes, image);
            assert.deepEqual(hashes, [
                merchantNameHash(brand),
                merchantNameHash(brand, 1),
            ]);
            // A successful legacy lookup should still work on the next request in the same visit.
            assert.ok(
                await service.merchant({ domain: null, brand }, signal()),
            );
        }
        await service.close();
    }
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
test("contribution retries a legacy Worker rejection once without downgrading on an updated Worker", async () => {
    const brand = "Acme Shop";
    for (const updated of [false, true]) {
        const hashes: string[] = [];
        const headers = updated
            ? { "X-Stash-Api-Version": "1", "X-Stash-Merchant-Alias": "sha512" }
            : { "X-Stash-Api-Version": "1" };
        const { service } = fixture({
            fetch: async (_url, init) => {
                const payload = JSON.parse(String(init?.body));
                hashes.push(payload.merchantHash);
                assert.equal(Object.hasOwn(payload, "brand"), false);

                return hashes.length === 1
                    ? Response.json(
                          { apiVersion: "1", error: "invalid_request" },
                          { status: 400, headers },
                      )
                    : Response.json({ apiVersion: "1", status: "stored" });
            },
        });
        const result = await service.contribute(
            { domain: "example.com", provider: "brandfetch", brand },
            signal(),
        );
        assert.equal(result, !updated);
        assert.deepEqual(
            hashes,
            updated
                ? [merchantNameHash(brand)]
                : [merchantNameHash(brand), merchantNameHash(brand, 1)],
        );
        await service.close();
    }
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
        0,
    );
    assert.equal(calls.length, 1);
    now = 60_001;
    await service.lookup("example.com", signal());
    assert.equal(calls.length, 2);
    await service.close();
});

test("CDN Age and transfer time shorten cache lifetime instead of restarting it", async () => {
    let now = 0;
    const { service } = fixture({
        clock: () => now,
        fetch: async () => {
            now += 2000;
            const response = raster();
            response.headers.set("age", "50");
            return response;
        },
    });
    assert.equal(
        (await service.lookup("example.com", signal()))?.cacheSeconds,
        8,
    );
    await service.close();
});

test("cancelling one deduplicated caller preserves another caller's request", async () => {
    let finish: (() => void) | undefined;
    let networkSignal: AbortSignal | null | undefined;
    const { service } = fixture({
        fetch: async (_url, init) => {
            networkSignal = init?.signal;
            await new Promise<void>((resolve) => {
                finish = resolve;
            });
            return raster();
        },
    });
    const first = new AbortController();
    const a = service.lookup("example.com", first.signal);
    const b = service.lookup("example.com", signal());
    await new Promise((resolve) => setImmediate(resolve));
    first.abort();
    assert.equal(networkSignal?.aborted, false);
    finish?.();
    assert.equal(await a, null);
    assert.ok(await b);
    await service.close();
});

test("shutdown during a licensing read cannot start a later contribution", async () => {
    let release: (() => void) | undefined;
    const { service, calls } = fixture({
        isPro: async () => {
            await new Promise<void>((resolve) => {
                release = resolve;
            });
            return false;
        },
    });
    const contribution = service.contribute(
        { domain: "example.com", provider: "iconhorse" },
        signal(),
    );
    await new Promise((resolve) => setImmediate(resolve));
    await service.close();
    release?.();
    assert.equal(await contribution, false);
    assert.equal(calls.length, 0);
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

test("a real streaming provider response is cancelled at the image deadline", async (t) => {
    let closed: (() => void) | undefined;
    const disconnected = new Promise<void>((resolve) => {
        closed = resolve;
    });
    const upstream = createServer((_request, response) => {
        response.writeHead(200, { "content-type": "image/webp", etag });
        response.write(image.subarray(0, 12));
        response.once("close", () => closed?.());
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    t.after(
        () =>
            new Promise<void>((resolve) => {
                upstream.closeAllConnections();
                upstream.close(() => resolve());
            }),
    );
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    const { service, issues } = fixture({
        timeoutMs: 100,
        fetch: (_input, init) => fetch(url, init),
    });
    t.after(() => service.close());
    assert.equal(await service.lookup("example.com", signal()), null);
    await disconnected;
    assert.deepEqual(issues, ["unavailable"]);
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
