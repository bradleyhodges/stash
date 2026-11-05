import assert from "node:assert/strict";
import { test } from "node:test";

import Fastify from "fastify";

import { requestLifetime } from "../src/lib/request-lifetime.js";

test("the response deadline remains active after a real POST body completes", {
    timeout: 5000,
}, async (t) => {
    const app = Fastify();
    let timeouts = 0;
    app.post("/deadline", async (request, reply) => {
        const lifetime = requestLifetime(request, reply, {
            timeoutMs: 25,
            onTimeout: () => {
                timeouts++;
                void reply.code(503).send({ error: "deadline" });
            },
        });
        try {
            await new Promise<void>((resolve) =>
                lifetime.signal.addEventListener("abort", () => resolve(), {
                    once: true,
                }),
            );
            assert.equal(lifetime.signal.reason.name, "TimeoutError");
        } finally {
            lifetime.cleanup();
        }
    });
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    t.after(() => app.close());
    const response = await fetch(`${origin}/deadline`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ complete: true }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "deadline" });
    assert.equal(timeouts, 1);
});
