import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { readConfig } from "../src/config.js";
import { buildServer } from "../src/server.js";

test("the whole-body deadline closes a trickling hijacked proxy request and its upstream", async () => {
    let upstreamBytes = 0;
    let upstreamClosed = false;
    const upstream = createServer((incoming, response) => {
        incoming.on("data", (chunk: Buffer) => {
            upstreamBytes += chunk.length;
        });
        incoming.once("close", () => {
            upstreamClosed = true;
        });
        incoming.once("end", () => response.end("received"));
    });
    await new Promise<void>((resolve) =>
        upstream.listen(0, "127.0.0.1", resolve),
    );
    const address = upstream.address();
    assert.ok(address && typeof address !== "string");
    const app = await buildServer({
        config: {
            ...readConfig({ NEXT_ORIGIN: `http://127.0.0.1:${address.port}` }),
            proxyIdleTimeoutMs: 100,
        },
        logger: false,
        dependencies: {
            probe: async () => {},
            migrate: async () => {},
            hasAdministrator: async () => false,
            close: async () => {},
        },
    });
    app.lifecycle.start();
    await app.lifecycle.waitForAttempt();
    const origin = await app.server.listen({ host: "127.0.0.1", port: 0 });
    const client = request(`${origin}/api/upload`, { method: "POST" });
    client.on("error", () => {});
    let clientClosed = false;
    client.once("close", () => {
        clientClosed = true;
    });

    // Keep both sockets active without completing the body or sending response headers.
    client.write("a");
    const trickle = setInterval(() => {
        if (!client.destroyed) client.write("a");
    }, 20);
    try {
        await delay(500);
        assert.ok(upstreamBytes > 1, "The request reached the actual upstream");
        assert.equal(clientClosed, true, "The body deadline closes the client");
        assert.equal(
            upstreamClosed,
            true,
            "Client closure cancels the upstream",
        );
    } finally {
        clearInterval(trickle);
        client.destroy();
        await app.server.close();
        upstream.closeAllConnections();
        await new Promise<void>((resolve) => upstream.close(() => resolve()));
    }
});
