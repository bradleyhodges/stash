import assert from "node:assert/strict";
import { createServer, type Socket } from "node:net";
import { test } from "node:test";

import { session } from "../../src/services/recovery/database-resources.js";

test("cancellation during PostgreSQL startup settles before any application callback runs", {
    timeout: 1500,
}, async (t) => {
    const sockets = new Set<Socket>();
    const cancel = new AbortController();
    const server = createServer((socket) => {
        sockets.add(socket);
        socket.on("error", () => {});
        socket.on("close", () => sockets.delete(socket));
        // The TCP connection succeeds, but no authentication/ReadyForQuery response is returned.
        socket.once("data", () => cancel.abort());
    });
    await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
    );
    t.after(async () => {
        for (const socket of sockets) socket.destroy();
        await new Promise<void>((resolve) => server.close(() => resolve()));
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    let called = false;
    await assert.rejects(
        session(
            {
                url: new URL(
                    `postgresql://fixture:unused@127.0.0.1:${address.port}/fixture`,
                ),
                cluster: "test",
                ssl: false,
            },
            cancel.signal,
            async () => {
                called = true;
            },
        ),
    );
    assert.equal(called, false);
});
