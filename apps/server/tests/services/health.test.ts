import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

import { webHealthy } from "../../src/services/health.js";

test("Pro health requires an exact live web response and fails closed on redirects, errors and cancellation", async (t) => {
    let mode = "ready";
    const server = createServer((request, response) => {
        assert.equal(request.url, "/health");
        if (mode === "redirect") response.writeHead(302, { location: "/auth" });
        if (mode === "unavailable") response.writeHead(503);
        if (mode === "stalled") {
            response.write("OK");
            return;
        }
        response.end(mode === "ready" ? "OK" : "unexpected-body");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    t.after(
        () =>
            new Promise<void>((done) => {
                server.closeAllConnections();
                server.close(() => done());
            }),
    );
    const origin = new URL(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    );

    assert.equal(await webHealthy(origin, new AbortController().signal), true);
    for (const failure of ["redirect", "unavailable", "wrong-body"]) {
        mode = failure;
        assert.equal(
            await webHealthy(origin, new AbortController().signal),
            false,
        );
    }
    assert.equal(await webHealthy(origin, AbortSignal.abort()), false);
    mode = "stalled";
    assert.equal(await webHealthy(origin, new AbortController().signal), false);
});
