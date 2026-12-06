import assert from "node:assert/strict";
import { type ClientRequest, request } from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import Fastify from "fastify";

import { setupRoutes } from "../../src/setup/routes.js";
import type { createSetupService } from "../../src/setup/service.js";
import { sealedSetupBody, setupInput } from "./fixtures.js";

type Service = ReturnType<typeof createSetupService>;
async function fixture(overrides: Partial<Service> = {}, timeout = 1000) {
    const server = Fastify();
    await server.register(
        setupRoutes({
            requestTimeoutMs: timeout,
            secret: () => "real-http-setup-test-secret-at-least-32-characters",
            service: {
                available: async () => true,
                status: async () => ({
                    configured: false,
                    defaults: {
                        currency: "AUD",
                        timezone: "Australia/Perth",
                        holidaysCountry: "AU",
                        holidaysState: "WA",
                    },
                    redbarkConfigured: false,
                    redbarkManaged: false,
                }),
                validateRedbark: async (_value, signal) => {
                    await delay(30);
                    signal.throwIfAborted();

                    return { valid: true };
                },
                provision: async (_body, signal) => {
                    await delay(30);
                    signal.throwIfAborted();

                    return { created: true, pro: "not_requested" };
                },
                ...overrides,
            },
        }),
        { prefix: "/_core/setup" },
    );
    const origin = await server.listen({ host: "127.0.0.1", port: 0 });
    const status = await fetch(`${origin}/_core/setup/status`);
    const body = (await status.json()) as { csrfToken: string };
    const headers = {
        origin,
        cookie: status.headers.get("set-cookie")?.split(";")[0] ?? "",
        "x-stash-setup-token": body.csrfToken,
        "content-type": "application/json",
    };

    return { server, origin, headers };
}

test("real HTTP POST body completion does not cancel asynchronous setup", {
    timeout: 5000,
}, async () => {
    const f = await fixture();
    try {
        const validation = await fetch(`${f.origin}/_core/setup/redbark`, {
            method: "POST",
            headers: f.headers,
            body: await sealedSetupBody(f.origin, f.headers, "redbark", {
                apiKey: "test",
            }),
        });
        assert.equal(validation.status, 200);
        assert.deepEqual(await validation.json(), { valid: true });
        const provision = await fetch(`${f.origin}/_core/setup/provision`, {
            method: "POST",
            headers: f.headers,
            body: await sealedSetupBody(
                f.origin,
                f.headers,
                "provision",
                setupInput,
            ),
        });
        assert.equal(provision.status, 201);
        assert.deepEqual(await provision.json(), {
            created: true,
            pro: "not_requested",
        });
    } finally {
        await f.server.close();
    }
});

test("real client disconnect cancels the setup operation after its body was consumed", {
    timeout: 5000,
}, async (t) => {
    let started = () => {},
        cancelled = () => {};
    const ready = new Promise<void>((resolve) => {
        started = resolve;
    });
    const stopped = new Promise<void>((resolve) => {
        cancelled = resolve;
    });
    const f = await fixture({
        validateRedbark: async (_value, signal) => {
            started();
            if (!signal.aborted)
                await new Promise<void>((resolve) =>
                    signal.addEventListener("abort", () => resolve(), {
                        once: true,
                    }),
                );
            cancelled();
            signal.throwIfAborted();

            return { valid: true };
        },
    });
    let client: ClientRequest | undefined;
    try {
        const body = await sealedSetupBody(f.origin, f.headers, "redbark", {
            apiKey: "test",
        });
        let settle = (_error: Error): void => {};
        const outcome = new Promise<Error>((resolve) => {
            settle = resolve;
        });
        client = request(
            `${f.origin}/_core/setup/redbark`,
            {
                method: "POST",
                headers: {
                    ...f.headers,
                    "content-length": Buffer.byteLength(body),
                },
                agent: false,
                signal: t.signal,
            },
            (response) => {
                response.resume();
                settle(
                    new Error(
                        `Unexpected setup response: ${response.statusCode}`,
                    ),
                );
            },
        );
        client.once("error", settle);
        client.end(body);
        const premature = await Promise.race([ready.then(() => null), outcome]);
        if (premature) throw premature;

        // Close the actual socket after the service opens the body and enters validation.
        const disconnect = new Error("Fixture client disconnected");
        client.destroy(disconnect);
        assert.equal(await outcome, disconnect);
        await stopped;
    } finally {
        client?.destroy();
        await f.server.close();
    }
});

test("owned setup deadlines also bound admission and prevent a late mutation", {
    timeout: 5000,
}, async () => {
    let mutated = false,
        released = () => {};
    const gate = new Promise<void>((resolve) => {
        released = resolve;
    });
    const f = await fixture(
        {
            available: async () => {
                await gate;

                return true;
            },
            provision: async () => {
                mutated = true;

                return { created: true, pro: "not_requested" };
            },
        },
        40,
    );
    try {
        const response = await fetch(`${f.origin}/_core/setup/provision`, {
            method: "POST",
            headers: f.headers,
            body: "{}",
        });
        assert.equal(response.status, 503);
        await response.arrayBuffer();
        released();
        await delay(20);
        assert.equal(mutated, false);
    } finally {
        released();
        await f.server.close();
    }
});
