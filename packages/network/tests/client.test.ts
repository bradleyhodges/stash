import assert from "node:assert/strict";
import type { ServerResponse } from "node:http";
import { type Agent, get } from "node:https";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { createNetworkClient } from "../client";
import { dnsFixture, httpFixture, settings } from "./fixtures";

test("configured fetch uses custom DNS while preserving URL, Host, body and redirects", async (t) => {
    const dns = await dnsFixture();
    const http = await httpFixture((request, response) => {
        if (request.url === "/redirect") {
            response.writeHead(302, { location: "/final" });
            response.end();
        } else {
            response.end(
                JSON.stringify({
                    host: request.headers.host,
                    path: request.url,
                }),
            );
        }
    });
    t.after(dns.close);
    t.after(http.close);
    const client = createNetworkClient(async () => settings, dns);
    t.after(client.close);
    const response = await client.fetch(`${http.url}/redirect`);
    assert.equal(response.url, `${http.url}/final`);
    assert.equal(response.redirected, true);
    assert.deepEqual(await response.json(), {
        host: `fixture.test:${http.port}`,
        path: "/final",
    });
    assert.ok(dns.queries.length > 0);
});

test("the absolute request deadline aborts headers and a stalled response body", async (t) => {
    const http = await httpFixture((request, response) => {
        if (request.url === "/body") {
            response.write("partial response");
        }
    });
    t.after(http.close);
    const client = createNetworkClient(async () => ({
        ...settings,
        is_network_api_request_timeout_secs: 1,
    }));
    t.after(client.close);
    const url = `http://127.0.0.1:${http.port}`;
    const started = Date.now();
    await assert.rejects(client.fetch(`${url}/headers`), {
        name: "TimeoutError",
    });
    assert.ok(Date.now() - started < 2500);
    const response = await client.fetch(`${url}/body`);
    await assert.rejects(
        response.text(),
        (error) =>
            error instanceof Error &&
            ["AbortError", "TimeoutError"].includes(error.name),
    );
});

test("Request signals and explicit caller signals retain cancellation", async (t) => {
    const http = await httpFixture(() => undefined);
    t.after(http.close);
    const client = createNetworkClient(async () => settings);
    t.after(client.close);
    const controller = new AbortController();
    const reason = new Error("Caller stopped the operation");
    const operation = client.fetch(
        new Request(`http://127.0.0.1:${http.port}`, {
            signal: controller.signal,
        }),
    );
    controller.abort(reason);
    await assert.rejects(operation, (error) => error === reason);
    await assert.rejects(
        client.fetch(`http://127.0.0.1:${http.port}`, {
            signal: controller.signal,
        }),
        (error) => error === reason,
    );
});

test("configuration changes leave in-flight redirects intact and replace new request DNS policy", async (t) => {
    const dns = await dnsFixture();
    let releaseRedirect!: () => void;
    const redirectSeen = new Promise<void>((resolve) => {
        releaseRedirect = resolve;
    });
    const http = await httpFixture((request, response) => {
        if (request.url === "/redirect") {
            releaseRedirect();
            setTimeout(() => {
                response.writeHead(302, { location: "/finished" });
                response.end();
            }, 100);
        } else {
            response.end("finished");
        }
    });
    t.after(dns.close);
    t.after(http.close);
    let current = { ...settings };
    const client = createNetworkClient(async () => current, dns);
    t.after(client.close);
    const original = client.fetch(`${http.url}/redirect`);
    await redirectSeen;
    current = { ...settings, is_network_force_ipv4_resolution: true };
    assert.equal(
        await (await client.fetch(`${http.url}/new`)).text(),
        "finished",
    );
    assert.equal(await (await original).text(), "finished");
    assert.ok(dns.queries.some((query) => query.type === 28));
    await assert.rejects(
        client.fetch(`http://[::1]:${http.port}`),
        (error) =>
            error instanceof Error &&
            error.cause instanceof Error &&
            error.cause.message.includes("IPv6"),
    );
});

test("pool LRU can visit more than the origin limit sequentially", async (t) => {
    const dns = await dnsFixture();
    const http = await httpFixture((_request, response) => response.end("ok"));
    t.after(dns.close);
    t.after(http.close);
    const client = createNetworkClient(
        async () => ({ ...settings, is_network_force_ipv4_resolution: true }),
        dns,
    );
    t.after(client.close);
    for (let i = 0; i < 70; i += 1) {
        assert.equal(
            await (
                await client.fetch(`http://host-${i}.test:${http.port}`)
            ).text(),
            "ok",
        );
    }
});

test("configuration retirement drains an unfinished native fetch body before close resolves", async (t) => {
    let response!: ServerResponse;
    const http = await httpFixture((request, incoming) => {
        if (request.url === "/stream") {
            response = incoming;
            incoming.write("first");
        } else incoming.end("new policy");
    });
    t.after(http.close);
    let current = { ...settings };
    const client = createNetworkClient(async () => current);
    t.after(client.close);
    const url = `http://127.0.0.1:${http.port}`;
    const original = await client.fetch(`${url}/stream`);
    current = { ...settings, is_network_force_ipv4_resolution: true };
    assert.equal(await (await client.fetch(`${url}/new`)).text(), "new policy");
    let closed = false;
    const closing = client.close().then(() => {
        closed = true;
    });
    await delay(10);
    assert.equal(closed, false);
    response.end(" last");
    assert.equal(await original.text(), "first last");
    await closing;
    assert.equal(closed, true);
});

test("SDK helper owns its agent, enforces external cancellation and drains on close", async () => {
    const client = createNetworkClient(async () => settings);
    const controller = new AbortController();
    let destroyed = false;
    let entered!: () => void;
    const ready = new Promise<void>((resolve) => {
        entered = resolve;
    });
    const operation = client.withHttpsAgent(
        async ({ agent, timeout, signal }) => {
            assert.equal(timeout, 30_000);
            assert.equal(signal.aborted, false);
            assert.equal(agent.maxTotalSockets, 8);
            const destroy = agent.destroy.bind(agent);
            agent.destroy = () => {
                destroyed = true;
                destroy();
            };
            entered();

            return new Promise<never>(() => undefined);
        },
        controller.signal,
    );
    await ready;
    let closed = false;
    const closing = client.close().then(() => {
        closed = true;
    });
    await delay(10);
    assert.equal(closed, false);
    controller.abort(new Error("Worker deadline"));
    await assert.rejects(operation, { message: "Worker deadline" });
    await closing;
    assert.equal(destroyed, true);
    await assert.rejects(client.fetch("http://localhost"), /closed/);
});

test("configuration loading is deduplicated and pre-aborted requests do not load settings", async () => {
    let calls = 0;
    const client = createNetworkClient(async () => {
        calls += 1;

        return settings;
    });
    const signal = AbortSignal.abort(new Error("cancelled"));
    await assert.rejects(
        client.fetch("http://localhost", { signal }),
        /cancelled/,
    );
    assert.equal(calls, 0);
    const results = await Promise.all(
        Array.from({ length: 10 }, () =>
            client.withHttpsAgent(async () => "done"),
        ),
    );
    assert.equal(calls, 1);
    assert.deepEqual(results, Array(10).fill("done"));
    await client.close();
});

test("a saturated origin queue rejects excess requests and cancellation releases it", async (t) => {
    const http = await httpFixture(() => undefined);
    t.after(http.close);
    const client = createNetworkClient(async () => settings);
    t.after(client.close);
    const controller = new AbortController();
    const pending = Array.from({ length: 65 }, () =>
        client.fetch(`http://127.0.0.1:${http.port}`, {
            signal: controller.signal,
        }),
    );
    const settled = Promise.allSettled(pending);
    await assert.rejects(
        pending[64],
        (error) =>
            error instanceof Error &&
            error.cause instanceof Error &&
            error.cause.message.includes("queue is full"),
    );
    controller.abort();
    await settled;
});

test("SDK agents reject IPv6 literals under IPv4-only policy and cannot be reused after completion", async () => {
    const client = createNetworkClient(async () => ({
        ...settings,
        is_network_force_ipv4_resolution: true,
    }));
    let retainedAgent: Agent | undefined;
    await client.withHttpsAgent(async ({ agent }) => {
        retainedAgent = agent;
        await assert.rejects(
            new Promise((resolve, reject) => {
                get("https://[::1]", { agent }, resolve).on("error", reject);
            }),
            /IPv6 destinations/,
        );
    });
    await assert.rejects(
        new Promise((resolve, reject) => {
            get("https://localhost", { agent: retainedAgent }, resolve).on(
                "error",
                reject,
            );
        }),
        /operation has ended/,
    );
    await client.close();
});
