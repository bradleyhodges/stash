import assert from "node:assert/strict";
import type { LookupAddress } from "node:dns";
import { test } from "node:test";

import { NetworkDns } from "../dns";
import { networkPolicy } from "../settings";
import { dnsFixture, settings } from "./fixtures";

test("custom DNS returns both families and deduplicates simultaneous queries", async (t) => {
    const fixture = await dnsFixture();
    t.after(fixture.close);
    const dns = new NetworkDns(networkPolicy(settings), fixture);
    t.after(() => dns.close());
    const answers = await Promise.all(
        Array.from({ length: 20 }, () => dns.resolve("fixture.test")),
    );
    assert.deepEqual(answers[0], [
        { address: "127.0.0.1", family: 4 },
        { address: "::1", family: 6 },
    ]);
    assert.equal(fixture.queries.length, 2);
    await dns.resolve("fixture.test");
    assert.equal(
        fixture.queries.length,
        4,
        "disabled cache does not retain answers",
    );
});

test("DNS TTL expires exactly, zero disables retention, minimum and maximum clamp TTL", async (t) => {
    for (const [ttl, min, max, expected] of [
        [20, 0, -1, 20],
        [20, 40, -1, 40],
        [20, 0, 5, 5],
        [0, 0, -1, 0],
        [20, 0, 0, 0],
    ]) {
        await t.test(
            `TTL ${ttl}, minimum ${min}, maximum ${max}`,
            async (context) => {
                const fixture = await dnsFixture(ttl);
                context.after(fixture.close);
                let now = 1000;
                const dns = new NetworkDns(
                    networkPolicy({
                        ...settings,
                        is_network_use_dns_cache: true,
                        network_dns_cache_min_ttl: min,
                        network_dns_cache_max_ttl: max,
                    }),
                    { ...fixture, now: () => now },
                );
                context.after(() => dns.close());
                await dns.resolve("ttl.test", { family: 4 });
                if (expected > 0) {
                    now += expected * 1000 - 1;
                    await dns.resolve("ttl.test", { family: 4 });
                    assert.equal(fixture.queries.length, 1);
                    now += 1;
                }
                await dns.resolve("ttl.test", { family: 4 });
                assert.equal(fixture.queries.length, 2);
            },
        );
    }
});

test("IPv4-only DNS never issues AAAA and localhost/literals never use DNS", async (t) => {
    const fixture = await dnsFixture();
    t.after(fixture.close);
    const dns = new NetworkDns(
        networkPolicy({ ...settings, is_network_force_ipv4_resolution: true }),
        fixture,
    );
    t.after(() => dns.close());
    assert.deepEqual(await dns.resolve("private-service", { all: true }), [
        { address: "127.0.0.1", family: 4 },
    ]);
    assert.deepEqual(fixture.queries, [{ name: "private-service", type: 1 }]);
    assert.deepEqual(await dns.resolve("localhost."), [
        { address: "127.0.0.1", family: 4 },
    ]);
    assert.deepEqual(await dns.resolve("api.localhost"), [
        { address: "127.0.0.1", family: 4 },
    ]);
    assert.deepEqual(await dns.resolve("10.0.0.2"), [
        { address: "10.0.0.2", family: 4 },
    ]);
    await assert.rejects(dns.resolve("::1"), { code: "EAI_ADDRFAMILY" });
    assert.equal(fixture.queries.length, 1);
});

test("custom DNS failures never fall back to OS and failed answers are not cached", async (t) => {
    const fixture = await dnsFixture();
    t.after(fixture.close);
    const dns = new NetworkDns(
        networkPolicy({ ...settings, is_network_use_dns_cache: true }),
        {
            ...fixture,
            systemLookup: () => {
                throw new Error("System DNS must not run");
            },
        },
    );
    t.after(() => dns.close());
    await assert.rejects(dns.resolve("missing.test"), { code: "ENOTFOUND" });
    await assert.rejects(dns.resolve("missing.test"), { code: "ENOTFOUND" });
    assert.equal(fixture.queries.length, 4);
    await assert.rejects(dns.resolve("failed.test"), { code: "ESERVFAIL" });
});

test("OS DNS preserves private names and applies the documented bounded synthetic TTL", async (t) => {
    let calls = 0;
    let now = 0;
    const dns = new NetworkDns(
        networkPolicy({
            ...settings,
            is_network_use_custom_dns_resolver: false,
            is_network_use_dns_cache: true,
        }),
        {
            now: () => now,
            systemLookup: async (hostname: string) => {
                assert.equal(hostname, "private-service");
                calls += 1;

                return [{ address: "192.168.1.42", family: 4 }];
            },
        },
    );
    t.after(() => dns.close());
    const first = await dns.resolve("private-service");
    first[0].address = "not-the-cached-address";
    now = 59_999;
    assert.deepEqual(await dns.resolve("private-service"), [
        { address: "192.168.1.42", family: 4 },
    ]);
    assert.equal(calls, 1);
    now = 60_000;
    await dns.resolve("private-service");
    assert.equal(calls, 2);
});

test("DNS LRU evicts the oldest entry while retaining a recently accessed entry", async (t) => {
    const fixture = await dnsFixture();
    t.after(fixture.close);
    const dns = new NetworkDns(
        networkPolicy({ ...settings, is_network_use_dns_cache: true }),
        fixture,
    );
    t.after(() => dns.close());
    for (let i = 0; i < 1024; i += 1) {
        await dns.resolve(`host-${i}.test`, { family: 4 });
    }
    await dns.resolve("host-0.test", { family: 4 });
    await dns.resolve("additional.test", { family: 4 });
    await dns.resolve("host-0.test", { family: 4 });
    assert.equal(fixture.queries.length, 1025);
    await dns.resolve("host-1.test", { family: 4 });
    assert.equal(fixture.queries.length, 1026);
});

test("settings validate server families, cache bounds, timeout bounds and custom IPv4 availability", () => {
    for (const invalid of [
        { network_dns_cache_min_ttl: -1 },
        { network_dns_cache_max_ttl: -2 },
        { network_dns_cache_min_ttl: 20, network_dns_cache_max_ttl: 10 },
        { is_network_api_request_timeout_secs: 0 },
        { is_network_api_request_timeout_secs: 301 },
        { network_custom_dns_resolver_ipv4_primary: "dns.example.com" },
        { network_custom_dns_resolver_ipv4_primary: "" },
        {
            network_custom_dns_resolver_ipv4_primary: "",
            network_custom_dns_resolver_ipv6_primary: "::1",
            is_network_force_ipv4_resolution: true,
        },
    ]) {
        assert.throws(() => networkPolicy({ ...settings, ...invalid }));
    }
    assert.deepEqual(
        networkPolicy({
            ...settings,
            is_network_use_custom_dns_resolver: false,
        }).servers,
        [],
    );
});

test("the pending lookup limit rejects excess work and releases capacity on completion", async (t) => {
    const completions: ((value: LookupAddress[]) => void)[] = [];
    const dns = new NetworkDns(
        networkPolicy({
            ...settings,
            is_network_use_custom_dns_resolver: false,
        }),
        {
            systemLookup: () =>
                new Promise((resolve) => completions.push(resolve)),
        },
    );
    t.after(() => dns.close());
    const pending = Array.from({ length: 256 }, (_, i) =>
        dns.resolve(`pending-${i}.test`),
    );
    await assert.rejects(dns.resolve("excess.test"), { code: "EBUSY" });
    for (const complete of completions) {
        complete([{ address: "127.0.0.1", family: 4 }]);
    }
    await Promise.all(pending);
    const next = dns.resolve("next.test");
    completions.at(-1)?.([{ address: "127.0.0.1", family: 4 }]);
    assert.deepEqual(await next, [{ address: "127.0.0.1", family: 4 }]);
});
