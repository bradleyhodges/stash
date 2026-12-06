import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import type {
    RecordWithTtl,
    ResolveOptions,
    ResolveWithTtlOptions,
} from "node:dns";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import {
    createServer as createHttpsServer,
    get as httpsGet,
    type ServerOptions,
} from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { getCACertificates, setDefaultCACertificates } from "node:tls";
import { promisify } from "node:util";

import { createNetworkClient } from "@repo/network/client";
import type { NetworkSettings } from "@repo/network/settings";
import {
    chaChaTls,
    hybridTls,
    type TlsPolicy,
    tlsErrorCause,
} from "@repo/network/tls";

import { createProNetwork } from "../src/services/network-policy.js";
import { ProError } from "../src/services/pro/errors.js";
import { createProService } from "../src/services/pro/service.js";
import { proFixtureKey } from "./pro/state-fixture.js";

const settings: NetworkSettings = {
    is_network_use_dns_cache: true,
    network_dns_cache_min_ttl: 60,
    network_dns_cache_max_ttl: 600,
    is_network_use_custom_dns_resolver: true,
    network_custom_dns_resolver_ipv4_primary: "127.0.0.1",
    network_custom_dns_resolver_ipv4_secondary: "",
    network_custom_dns_resolver_ipv6_primary: "::1",
    network_custom_dns_resolver_ipv6_secondary: "",
    is_network_force_ipv4_resolution: true,
    is_network_api_request_timeout_secs: 30,
};
const offline = () =>
    Object.assign(new Error("private database connection details"), {
        code: "ECONNREFUSED",
    });
const snapshotPath = (directory: string) =>
    join(directory, "pro-network", "policy.json");
const metadata = {
    isDocker: true,
    os: "linux",
    osVersion: "6",
    sourceVersion: "1",
    sourceCommit: "abc",
    postgresVersion: "18",
};
const entitlement = {
    apiVersion: "1",
    instanceId: "instance_0123456789",
    entitlement: {
        status: "active",
        subscriptionStatus: "active",
        features: ["market_data", "remote_backups", "uptime_monitoring"],
        checkedAt: "2026-10-28T00:00:00Z",
    },
};

test("Pro HTTPS requires ChaCha20 and hybrid key agreement while verifying the peer identity", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-tls-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const keyPath = join(directory, "localhost.key");
    const certPath = join(directory, "localhost.crt");
    try {
        await promisify(execFile)(
            "openssl",
            [
                "req",
                "-new",
                "-x509",
                "-newkey",
                "rsa:2048",
                "-nodes",
                "-batch",
                "-days",
                "1",
                "-subj",
                "/CN=localhost",
                "-addext",
                "subjectAltName=DNS:localhost",
                "-keyout",
                keyPath,
                "-out",
                certPath,
            ],
            { windowsHide: true },
        );
    } catch (error) {
        if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
        ) {
            t.skip(
                "OpenSSL is unavailable to generate a disposable test certificate",
            );
            return;
        }
        throw error;
    }

    const [key, cert] = await Promise.all([
        readFile(keyPath, "utf8"),
        readFile(certPath, "utf8"),
    ]);
    const trusted = getCACertificates("default");
    setDefaultCACertificates([...trusted, cert]);
    t.after(() => setDefaultCACertificates(trusted));

    const network = createProNetwork({
        dataDirectory: directory,
        env: {},
        loadSettings: async () => ({
            ...settings,
            is_network_use_custom_dns_resolver: false,
            is_network_api_request_timeout_secs: 3,
        }),
    });
    t.after(() => network.close());

    /** Listen on loopback with the selected cipher suites and supported groups. */
    const listen = async (options: ServerOptions): Promise<number> => {
        let cipher: string | undefined;
        const server = createHttpsServer(
            {
                cert,
                key,
                minVersion: "TLSv1.3",
                honorCipherOrder: true,
                ...options,
            },
            (_request, response) => {
                response.setHeader("Connection", "close");
                response.end(cipher);
            },
        );
        server.on("secureConnection", (socket) => {
            cipher = socket.getCipher().standardName;
        });
        t.after(() => {
            server.closeAllConnections();
            server.close();
        });
        await new Promise<void>((ready) =>
            server.listen(0, "127.0.0.1", ready),
        );
        const address = server.address();
        assert.ok(address && typeof address !== "string");

        return address.port;
    };

    const chacha = "TLS_CHACHA20_POLY1305_SHA256";
    const aes = "TLS_AES_256_GCM_SHA384";
    const hybrid = "X25519MLKEM768";
    const tlsErrorCode = (error: unknown): string => {
        assert.ok(error instanceof ProError && error.retryable);
        assert.equal(error.code, "pro_tls_failed");
        const cause = error.cause;
        return cause instanceof Error && "code" in cause
            ? String(cause.code)
            : "";
    };
    const compatible = await listen({
        ciphers: `${aes}:${chacha}`,
        ecdhCurve: `${hybrid}:X25519`,
    });
    const response = await network.fetch(`https://localhost:${compatible}`);
    assert.equal(await response.text(), chacha);
    await assert.rejects(
        network.fetch(`https://127.0.0.1:${compatible}`),
        (error: unknown) =>
            tlsErrorCode(error) === "ERR_TLS_CERT_ALTNAME_INVALID",
    );

    // A process-wide TLS override must not disable this client's peer verification.
    const previousVerification = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    try {
        await assert.rejects(
            network.fetch(`https://127.0.0.1:${compatible}`),
            (error: unknown) =>
                tlsErrorCode(error) === "ERR_TLS_CERT_ALTNAME_INVALID",
        );
    } finally {
        if (previousVerification === undefined)
            delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
        else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previousVerification;
    }

    const aesOnly = await listen({ ciphers: aes, ecdhCurve: hybrid });
    const classicalOnly = await listen({
        ciphers: chacha,
        ecdhCurve: "X25519",
    });
    const classicalBoth = await listen({
        ciphers: `${aes}:${chacha}`,
        ecdhCurve: "X25519",
    });
    for (const port of [aesOnly, classicalOnly])
        await assert.rejects(
            network.fetch(`https://localhost:${port}`),
            (error: unknown) => /SSL.*HANDSHAKE/.test(tlsErrorCode(error)),
        );

    // Keep the strict policy on hybrid origins, while classical peers can still use ChaCha.
    const scopedPolicies = new Map<string, TlsPolicy>([
        [`https://localhost:${compatible}`, hybridTls],
        [`https://localhost:${aesOnly}`, hybridTls],
        [`https://localhost:${classicalBoth}`, chaChaTls],
    ]);
    const scoped = createNetworkClient(
        async () => ({
            ...settings,
            is_network_use_custom_dns_resolver: false,
        }),
        undefined,
        (origin) => scopedPolicies.get(origin),
    );
    t.after(scoped.close);
    await assert.rejects(scoped.fetch(`https://localhost:${aesOnly}`), {
        name: "TypeError",
    });
    const otherOrigin = await scoped.fetch(
        `https://localhost:${classicalOnly}`,
    );
    assert.equal(await otherOrigin.text(), chacha);
    const classical = await scoped.fetch(`https://localhost:${classicalBoth}`);
    assert.equal(await classical.text(), chacha);

    /** Run an SDK-style HTTPS request using the same policy and certificate verification. */
    const sdkRequest = (port: number): Promise<string> =>
        scoped.withHttpsAgent(
            ({ agent }) =>
                new Promise((resolve, reject) => {
                    const request = httpsGet(
                        `https://localhost:${port}`,
                        { agent },
                        (incoming) => {
                            let text = "";
                            incoming.setEncoding("utf8");
                            incoming.on("data", (chunk: string) => {
                                text += chunk;
                            });
                            incoming.on("end", () => resolve(text));
                            incoming.on("error", reject);
                        },
                    );
                    request.on("error", reject);
                }),
        );
    assert.equal(await sdkRequest(compatible), chacha);
    await assert.rejects(sdkRequest(aesOnly), (error: unknown) =>
        Boolean(tlsErrorCause(error)),
    );
    assert.equal(await sdkRequest(classicalOnly), chacha);
    assert.equal(await sdkRequest(classicalBoth), chacha);

    const untrusted = await listen({ ciphers: chacha, ecdhCurve: hybrid });
    setDefaultCACertificates(trusted);
    await assert.rejects(
        network.fetch(`https://localhost:${untrusted}`),
        (error: unknown) =>
            tlsErrorCode(error) === "DEPTH_ZERO_SELF_SIGNED_CERT",
    );
    const savedVerification = process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
    try {
        await assert.rejects(sdkRequest(compatible), {
            code: "DEPTH_ZERO_SELF_SIGNED_CERT",
        });
    } finally {
        if (savedVerification === undefined)
            delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
        else process.env.NODE_TLS_REJECT_UNAUTHORIZED = savedVerification;
    }
});

test("an active Pro heartbeat reaches HTTP with healthy false during database outage and after restart", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-network-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    let databaseAvailable = true,
        reads = 0;
    const pulses: boolean[] = [];
    t.mock.method(
        globalThis,
        "fetch",
        async (url: string | URL | Request, init?: RequestInit) => {
            assert.ok(
                init && "dispatcher" in init,
                "the production network client must provide its DNS dispatcher",
            );
            if (String(url).endsWith("/activate"))
                return Response.json(entitlement);
            assert.equal(
                String(url),
                "https://heartbeat.usestash.net/v1/heartbeat",
            );
            pulses.push(JSON.parse(String(init.body)).healthy);

            return Response.json({
                apiVersion: "1",
                receivedAt: new Date().toISOString(),
            });
        },
    );
    const networkOptions = {
        dataDirectory: directory,
        env: {},
        loadSettings: async () => {
            reads++;
            if (!databaseAvailable) throw offline();

            return settings;
        },
    };
    const network = createProNetwork(networkOptions);
    const service = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: network.fetch,
        health: async () => {
            if (!databaseAvailable) throw offline();

            return true;
        },
    });
    await service.activate("AAAAA-AAAAA-AAAAA-AAAAA-AAAAA");
    assert.deepEqual(
        JSON.parse(await readFile(snapshotPath(directory), "utf8")),
        { version: 1, settings },
    );
    databaseAvailable = false;
    await service.heartbeat();
    assert.deepEqual(pulses, [false]);
    await service.close();
    await network.close();
    const restartedNetwork = createProNetwork(networkOptions);
    const restarted = createProService({
        dataDirectory: directory,
        encryptionKey: proFixtureKey,
        metadata: async () => metadata,
        fetch: restartedNetwork.fetch,
        health: async () => {
            throw offline();
        },
    });
    await restarted.heartbeat();
    assert.deepEqual(pulses, [false, false]);
    assert.equal(reads, 3);
    assert.equal((await restarted.getStatus()).features.length, 3);
    await restarted.close();
    await restartedNetwork.close();
});

test("policy updates and explicit false, zero and empty environment overrides control real DNS transport", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-dns-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const server = createServer((_req, res) => {
        res.setHeader("Connection", "close");
        res.end("ok");
    });
    await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
    );
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    let current = { ...settings },
        available = true,
        customQueries = 0,
        systemQueries = 0;
    function resolve4(hostname: string): Promise<string[]>;
    function resolve4(
        hostname: string,
        options: ResolveWithTtlOptions,
    ): Promise<RecordWithTtl[]>;
    function resolve4(
        hostname: string,
        options: ResolveOptions,
    ): Promise<string[] | RecordWithTtl[]>;
    async function resolve4(_hostname: string, options?: ResolveOptions) {
        customQueries++;

        return options?.ttl
            ? [{ address: "127.0.0.1", ttl: 60 }]
            : ["127.0.0.1"];
    }
    const env: Record<string, string | undefined> = {};
    const network = createProNetwork({
        dataDirectory: directory,
        env,
        loadSettings: async () => {
            if (!available) throw offline();

            return current;
        },
        dns: {
            resolver: { resolve4, resolve6: async () => [], cancel: () => {} },
            systemLookup: async () => {
                systemQueries++;

                return [{ address: "127.0.0.1", family: 4 }];
            },
        },
    });
    t.after(network.close);
    const request = async () => {
        const response = await network.fetch(
            `http://fixture.test:${address.port}`,
        );
        assert.equal(await response.text(), "ok");
    };
    await request();
    assert.equal(customQueries, 1);
    assert.equal(systemQueries, 0);
    current = {
        ...settings,
        network_dns_cache_min_ttl: 0,
        network_dns_cache_max_ttl: 0,
    };
    await request();
    assert.equal(
        JSON.parse(await readFile(snapshotPath(directory), "utf8")).settings
            .network_dns_cache_max_ttl,
        0,
    );
    available = false;
    Object.assign(env, {
        STASH_IS_NETWORK_USE_DNS_CACHE: "false",
        STASH_IS_NETWORK_USE_CUSTOM_DNS_RESOLVER: "false",
        STASH_IS_NETWORK_FORCE_IPV4_RESOLUTION: "false",
        STASH_NETWORK_DNS_CACHE_MIN_TTL: "0",
        STASH_NETWORK_DNS_CACHE_MAX_TTL: "0",
        STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV4_PRIMARY: "",
        STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV6_PRIMARY: "",
    });
    await request();
    await request();
    assert.equal(systemQueries, 2);
    // Removing an environment override restores the saved database value rather than persisting the override.
    for (const key of Object.keys(env)) delete env[key];
    await request();
    assert.ok(customQueries >= 3);
    const calls = customQueries + systemQueries;
    env.STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV4_PRIMARY = "";
    env.STASH_NETWORK_CUSTOM_DNS_RESOLVER_IPV6_PRIMARY = "";
    await assert.rejects(request(), /not configured/);
    assert.equal(customQueries + systemQueries, calls);
    env.STASH_IS_NETWORK_USE_CUSTOM_DNS_RESOLVER = "false";
    env.STASH_IS_NETWORK_API_REQUEST_TIMEOUT_SECS = "0";
    await assert.rejects(request(), /not configured/);
});

test("missing, malformed and invalid policy never fall back to an unvalidated default", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-policy-reject-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    let value: unknown = settings,
        fail: unknown = offline(),
        requests = 0;
    t.mock.method(globalThis, "fetch", async () => {
        requests++;

        return Response.json({ ok: true });
    });
    const network = createProNetwork({
        dataDirectory: directory,
        env: {},
        loadSettings: async () => {
            if (fail) throw fail;

            return value;
        },
    });
    t.after(network.close);
    await assert.rejects(
        network.fetch("https://fixture.test"),
        /not configured/,
    );
    assert.equal(requests, 0);
    fail = null;
    await network.fetch("https://fixture.test");
    assert.equal(requests, 1);
    value = { ...settings, is_network_use_dns_cache: "false" };
    await assert.rejects(
        network.fetch("https://fixture.test"),
        /not configured/,
    );
    assert.equal(requests, 1);
    value = settings;
    fail = Object.assign(new Error("invalid credentials"), { code: "28P01" });
    await assert.rejects(network.fetch("https://fixture.test"));
    assert.equal(requests, 1);
    fail = offline();
    await writeFile(
        snapshotPath(directory),
        JSON.stringify({
            version: 1,
            settings: {
                ...settings,
                network_custom_dns_resolver_ipv4_primary:
                    "https://private.invalid",
            },
        }),
    );
    await assert.rejects(network.fetch("https://fixture.test"));
    assert.equal(requests, 1);
    await writeFile(
        snapshotPath(directory),
        JSON.stringify({
            version: 1,
            settings: {},
            secret: "must never persist",
        }),
    );
    await assert.rejects(network.fetch("https://fixture.test"));
    assert.equal(requests, 1);
});

test("slow database reads reuse the saved policy and pause drains writers without late snapshot mutation", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "stash-pro-policy-pause-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true }));
    let pending: Promise<unknown> | undefined,
        resolvePending: (value: unknown) => void = () => {},
        reads = 0;
    const network = createProNetwork({
        dataDirectory: directory,
        env: {},
        configurationTimeoutMs: 25,
        loadSettings: async () => {
            reads++;

            return pending ?? settings;
        },
    });
    await network.fetch("https://fixture.test");
    const before = await readFile(snapshotPath(directory), "utf8"),
        modified = (await stat(snapshotPath(directory))).mtimeMs;
    pending = new Promise((resolve) => {
        resolvePending = resolve;
    });
    await network.fetch("https://fixture.test");
    await network.fetch("https://fixture.test");
    assert.equal(reads, 2);
    const next = network.fetch("https://fixture.test");
    const rejected = assert.rejects(next, /cancelled/);
    await sleep(5);
    const release = await network.pause();
    await rejected;
    resolvePending({ ...settings, is_network_use_custom_dns_resolver: false });
    await sleep(10);
    assert.equal(await readFile(snapshotPath(directory), "utf8"), before);
    assert.equal((await stat(snapshotPath(directory))).mtimeMs, modified);
    await assert.rejects(
        network.fetch("https://fixture.test"),
        /operation is in progress/,
    );
    release();
    await network.close();
});
