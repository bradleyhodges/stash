import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

import { readConfig } from "../../src/config.ts";
import { buildServer } from "../../src/server.ts";

const mode = process.argv[2];
const upstream = createServer();
upstream.on("upgrade", (_request, socket) => {
    socket.on("error", () => socket.destroy());
    socket.on("end", () => socket.end());
    socket.resume();
});
await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
const app = await buildServer({
    config: readConfig({
        NODE_ENV: mode === "pending" ? "development" : "production",
        NEXT_ORIGIN: `http://127.0.0.1:${upstream.address().port}`,
        SHUTDOWN_GRACE_MS: "100",
    }),
    dependencies: {
        probe: async () => {},
        migrate: async () => {},
        hasAdministrator: async () => false,
        close: async () => {},
    },
    logger: false,
});
app.lifecycle.start();
await app.lifecycle.waitForAttempt();
await app.server.listen({ host: "127.0.0.1", port: 0 });
const client = connect({
    host: "127.0.0.1",
    port: app.server.server.address().port,
    allowHalfOpen: true,
});
client.on("error", () => {});
try {
    if (mode !== "half-open")
        app.server.server.on("upgrade", () => client.resetAndDestroy());
    const ended = new Promise((resolve) => client.once("end", resolve));
    client.resume();
    client.write(
        "GET /_next/webpack-hmr HTTP/1.1\r\nHost: stash.test\r\nOrigin: http://stash.test\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
    );
    if (mode === "half-open") await ended;
    else await delay(75);
    await Promise.race([
        app.server.close(),
        delay(400).then(() =>
            assert.fail("Upgrade socket exceeded the shutdown deadline"),
        ),
    ]);
} finally {
    client.destroy();
    await app.server.close();
    await new Promise((resolve) => upstream.close(resolve));
}
