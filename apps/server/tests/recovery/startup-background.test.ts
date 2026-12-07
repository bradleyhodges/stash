import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import type { NetworkSettings } from "@repo/network/settings";

import { createBackgroundServices } from "../../src/services/background.js";
import { createProNetwork } from "../../src/services/network-policy.js";
import { createProMonitor } from "../../src/services/pro/monitor.js";
import { createProService } from "../../src/services/pro/service.js";
import { createRecoveryBackgroundBarrier } from "../../src/services/recovery/startup-background.js";
import { proFixtureKey } from "../pro/state-fixture.js";

const settings: NetworkSettings = {
    is_network_use_dns_cache: true,
    network_dns_cache_min_ttl: 60,
    network_dns_cache_max_ttl: 600,
    is_network_use_custom_dns_resolver: false,
    network_custom_dns_resolver_ipv4_primary: "",
    network_custom_dns_resolver_ipv4_secondary: "",
    network_custom_dns_resolver_ipv6_primary: "",
    network_custom_dns_resolver_ipv6_secondary: "",
    is_network_force_ipv4_resolution: true,
    is_network_api_request_timeout_secs: 30,
};
const entitlement = {
    apiVersion: "1",
    instanceId: "instance_0123456789",
    entitlement: {
        status: "active",
        subscriptionStatus: "active",
        features: ["market_data", "remote_backups", "uptime_monitoring"],
        checkedAt: "2026-10-30T00:00:00Z",
    },
};
const metadata = async () => ({
    isDocker: true,
    os: "linux",
    osVersion: "6",
    sourceVersion: "1",
    sourceCommit: "abc",
    postgresVersion: "18",
});

test("an activated Pro monitor cannot write restored application state before recovery, then survives later database outages", async (t) => {
    const directory = await mkdtemp(
        join(tmpdir(), "stash-startup-background-"),
    );
    t.after(() => rm(directory, { recursive: true, force: true }));
    const seed = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata,
        fetch: async () => Response.json(entitlement),
    });
    await seed.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    await seed.close();
    let available = true;
    let reads = 0;
    const pulses: boolean[] = [];
    const requests: string[] = [];
    t.mock.method(
        globalThis,
        "fetch",
        async (url: string | URL | Request, init?: RequestInit) => {
            requests.push(String(url));
            assert.ok(init && "dispatcher" in init);
            if (String(url).endsWith("/heartbeat")) {
                pulses.push(JSON.parse(String(init.body)).healthy);
                return Response.json({
                    apiVersion: "1",
                    receivedAt: new Date().toISOString(),
                });
            }
            assert.equal(
                String(url),
                "https://entitlements.usestash.net/v1/entitlement",
            );
            return Response.json(entitlement);
        },
    );
    const network = createProNetwork({
        dataDirectory: directory,
        env: {},
        loadSettings: async () => {
            reads++;
            if (!available)
                throw Object.assign(new Error("fixture unavailable"), {
                    code: "ECONNREFUSED",
                });
            return settings;
        },
    });
    const pro = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata,
        fetch: network.fetch,
        health: async () => false,
    });
    let now = 0;
    let nextId = 0;
    const scheduled = new Map<number, { at: number; run(): void }>();
    const monitor = createProMonitor(pro, {
        scheduler: {
            now: () => now,
            set: (run, ms) => {
                const id = ++nextId;
                scheduled.set(id, { at: now + ms, run });
                return id;
            },
            clear: (id) => {
                scheduled.delete(id as number);
            },
        },
    });
    let starts = 0;
    const background = createRecoveryBackgroundBarrier(
        createBackgroundServices(
            {
                start: () => {
                    starts++;
                },
                stop: () => {},
                close: async () => {},
                pause: async () => () => {},
            },
            monitor,
            pro,
        ),
    );
    t.after(async () => {
        await background.close();
        await pro.close();
        await network.close();
    });
    const policy = join(directory, "pro-network", "policy.json");
    background.start();
    assert.equal(starts, 0);
    assert.equal(scheduled.size, 0);
    assert.equal(reads, 0);
    await assert.rejects(readFile(policy), { code: "ENOENT" });

    // An aborted reconciliation cannot release the writers, even if its awaited work just resolved.
    assert.throws(() => background.reconciled(AbortSignal.abort()));
    assert.equal(starts, 0);
    background.reconciled(new AbortController().signal);
    background.reconciled(new AbortController().signal);
    background.start();
    assert.equal(starts, 1);

    /** Run one scheduled monitor cycle and await its real file/network work with a finite bound. */
    const tick = async (elapsed: number): Promise<void> => {
        now += elapsed;
        for (const [id, entry] of [...scheduled]) {
            if (entry.at > now) continue;
            scheduled.delete(id);
            entry.run();
        }
        const limit = Date.now() + 5000;
        while (monitor.getState().active && Date.now() < limit) await delay(5);
        assert.equal(monitor.getState().active, false);
    };
    await tick(0);
    assert.deepEqual(pulses, [false]);
    assert.deepEqual(requests, [
        "https://heartbeat.usestash.net/v1/heartbeat",
        "https://entitlements.usestash.net/v1/entitlement",
    ]);
    assert.equal(monitor.getState().lastIssue, null);
    assert.deepEqual(
        JSON.parse(await readFile(policy, "utf8")).settings,
        settings,
    );
    available = false;
    await tick(60_000);
    assert.deepEqual(pulses, [false, false]);
    assert.equal(starts, 1);
});

test("shutdown wins over delayed reconciliation and retries cannot restart background work", async () => {
    for (const method of ["stop", "close"] as const) {
        let starts = 0;
        const background = createRecoveryBackgroundBarrier({
            start: () => {
                starts++;
            },
            stop: () => {},
            close: async () => {},
            pause: async () => () => {},
        });
        let finish: () => void = () => {};
        const pending = new Promise<void>((resolve) => {
            finish = resolve;
        }).then(() => background.reconciled(new AbortController().signal));
        background.start();
        await background[method]();
        finish();
        await pending;
        background.start();
        background.reconciled(new AbortController().signal);
        assert.equal(starts, 0);
    }
});

test("reconciliation can finish before the start request without starting early or twice", async () => {
    let starts = 0;
    const background = createRecoveryBackgroundBarrier({
        start: () => {
            starts++;
        },
        stop: () => {},
        close: async () => {},
        pause: async () => () => {},
    });
    background.reconciled(new AbortController().signal);
    assert.equal(starts, 0);
    background.start();
    background.start();
    assert.equal(starts, 1);
    await background.close();
});
