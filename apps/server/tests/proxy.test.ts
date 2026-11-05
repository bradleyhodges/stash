import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer, request } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { readConfig } from "../src/config.js";
import { buildServer } from "../src/server.js";

const dependencies = {
    probe: async () => {},
    migrate: async () => {},
    hasAdministrator: async () => false,
    close: async () => {},
};

test("rejected and pending websocket handshakes survive TCP resets and half-open peers", async () => {
    for (const mode of ["rejected", "pending", "half-open"]) {
        await promisify(execFile)(
            process.execPath,
            [
                "--import",
                "tsx",
                "--conditions=react-server",
                fileURLToPath(
                    new URL("./fixtures/upgrade-reset.mjs", import.meta.url),
                ),
                mode,
            ],
            { windowsHide: true, timeout: 3000 },
        );
    }
});

test("idle upstreams time out safely and client disconnects cancel the upstream response", async () => {
    let upstreamClosed: (() => void) | undefined;
    const closed = new Promise<void>((resolve) => {
        upstreamClosed = resolve;
    });
    const upstream = createServer((req, res) => {
        if (req.url === "/stream") {
            res.write("first");
            res.once("close", upstreamClosed ?? (() => {}));
        }
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    const app = await buildServer({
        config: readConfig({
            NEXT_ORIGIN: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`,
            NEXT_PROXY_IDLE_TIMEOUT_MS: "100",
        }),
        dependencies,
        logger: false,
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    await app.server.listen({ host: "127.0.0.1", port: 0 });
    const port = (app.server.server.address() as AddressInfo).port;
    try {
        const response = await fetch(`http://127.0.0.1:${port}/slow`);
        assert.equal(response.status, 502);
        assert.deepEqual(await response.json(), {
            error: "Web service unavailable",
        });
        await new Promise<void>((resolve, reject) => {
            const req = request(
                { host: "127.0.0.1", port, path: "/stream" },
                (res) => {
                    res.once("data", () => {
                        res.destroy();
                        resolve();
                    });
                },
            );
            req.on("error", reject);
            req.end();
        });
        await Promise.race([
            closed,
            new Promise<never>((_resolve, reject) => {
                setTimeout(
                    () => reject(new Error("Upstream was not cancelled")),
                    1000,
                ).unref();
            }),
        ]);
    } finally {
        await app.server.close();
        upstream.closeAllConnections();
        await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
});

test("development websocket upgrades preserve the handshake and shutdown closes both sockets", async () => {
    let upgraded = false;
    const upstream = createServer();
    upstream.on("upgrade", (_req, socket) => {
        upgraded = true;
        socket.on("end", () => socket.end());
        socket.resume();
        socket.write(
            "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\nhello",
        );
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    const app = await buildServer({
        config: readConfig({
            NEXT_ORIGIN: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`,
            NODE_ENV: "development",
            SHUTDOWN_GRACE_MS: "100",
        }),
        dependencies,
        logger: false,
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    await app.server.listen({ host: "127.0.0.1", port: 0 });
    const socket = connect(
        (app.server.server.address() as AddressInfo).port,
        "127.0.0.1",
    );
    try {
        const result = new Promise<string>((resolve, reject) => {
            let data = "";
            socket.on("data", (chunk) => {
                data += chunk.toString();
                if (data.includes("hello")) resolve(data);
            });
            socket.on("error", reject);
            socket.setTimeout(1500, () =>
                socket.destroy(new Error("Upgrade timed out")),
            );
        });
        socket.write(
            "GET /_next/webpack-hmr HTTP/1.1\r\nHost: stash.test\r\nOrigin: http://stash.test\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
        );
        assert.match(await result, /101 Switching Protocols/);
        assert.equal(upgraded, true);
        const stopped = new Promise<void>((resolve) =>
            socket.once("close", () => resolve()),
        );
        await app.server.close();
        await stopped;
    } finally {
        socket.destroy();
        await app.server.close();
        await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
});

test("shutdown drains an active response before closing dependencies", async () => {
    let finish: (() => void) | undefined;
    let closed = false;
    const upstream = createServer((_req, res) => {
        res.write("first");
        finish = () => res.end("last");
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    const app = await buildServer({
        config: readConfig({
            NEXT_ORIGIN: `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`,
            SHUTDOWN_GRACE_MS: "500",
        }),
        dependencies: {
            ...dependencies,
            close: async () => {
                closed = true;
            },
        },
        logger: false,
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    await app.server.listen({ host: "127.0.0.1", port: 0 });
    try {
        const response = await fetch(
            `http://127.0.0.1:${(app.server.server.address() as AddressInfo).port}/stream`,
        );
        const body = response.text();
        const started = Date.now();
        const shutdown = app.server.close();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.equal(closed, false);
        finish?.();
        assert.equal(await body, "firstlast");
        await shutdown;
        assert.equal(closed, true);
        assert.ok(
            Date.now() - started < 400,
            "Completed responses should not wait for the forced shutdown deadline",
        );
    } finally {
        finish?.();
        await app.server.close();
        upstream.closeAllConnections();
        await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
});
