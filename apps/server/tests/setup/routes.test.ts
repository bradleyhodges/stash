import assert from "node:assert/strict";
import { test } from "node:test";

import {
    credentialRecipient,
    type SetupCredentialOperation,
    sealCredentials,
} from "@repo/shared/recovery-key-transport.ts";
import Fastify from "fastify";

import { setupRoutes } from "../../src/setup/routes.js";
import { setupInput } from "./fixtures.js";

async function fixture(origin = "https://stash.example.test") {
    let configured = false,
        writes = 0,
        now = Date.now();
    let provisioned: unknown;
    const server = Fastify();
    await server.register(
        setupRoutes({
            secret: () => "setup-integration-secret-at-least-32-characters",
            origin,
            clock: () => now,
            service: {
                available: async () => !configured,
                status: async () =>
                    configured
                        ? { configured: true }
                        : {
                              configured: false,
                              defaults: {
                                  currency: "AUD",
                                  timezone: "Australia/Perth",
                                  holidaysCountry: "AU",
                                  holidaysState: "WA",
                              },
                              redbarkManaged: false,
                              redbarkConfigured: false,
                          },
                validateRedbark: async () => {
                    writes++;

                    return { valid: true };
                },
                provision: async (input) => {
                    writes++;
                    configured = true;
                    provisioned = input;

                    return { created: true, pro: "not_requested" };
                },
            },
        }),
        { prefix: "/_core/setup" },
    );
    const status = await server.inject({
        url: "/_core/setup/status",
        headers: { host: "stash.example.test" },
    });
    const cookie = status.headers["set-cookie"] as string;
    const headers = {
        host: "stash.example.test",
        origin,
        cookie: cookie.split(";")[0],
        "x-stash-setup-token": status.json().csrfToken,
    };
    /** Request a fresh recipient with the same signed setup cookie as the write. */
    const issue = (operation: SetupCredentialOperation) =>
        server.inject({
            method: "POST",
            url: "/_core/setup/credentials/recipient",
            headers,
            payload: { operation },
        });
    const seal = async (
        operation: SetupCredentialOperation,
        payload: unknown,
    ) => {
        const response = await issue(operation);
        assert.equal(response.statusCode, 200);
        assert.equal(response.headers["cache-control"], "private, no-store");
        return sealCredentials(
            `setup-${operation}`,
            credentialRecipient.parse(response.json()),
            payload,
        );
    };

    return {
        server,
        status,
        headers,
        issue,
        seal,
        writes: () => writes,
        provisioned: () => provisioned,
        expire: () => {
            now += 31 * 60_000;
        },
    };
}

test("anonymous setup requires same-origin signed cookie and never reopens after provision", async () => {
    const f = await fixture();
    try {
        assert.equal(f.status.headers["cache-control"], "private, no-store");
        assert.match(
            f.status.json().csrfToken,
            /^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{128}$/,
        );
        assert.match(
            String(f.status.headers["set-cookie"]),
            /HttpOnly; SameSite=Strict.*Secure/,
        );
        for (const headers of [
            { ...f.headers, origin: "https://other.example.test" },
            { ...f.headers, "x-stash-setup-token": "bad" },
            { ...f.headers, cookie: "" },
            {
                ...f.headers,
                cookie: `${f.headers.cookie}; ${f.headers.cookie}`,
            },
        ]) {
            const response = await f.server.inject({
                method: "POST",
                url: "/_core/setup/provision",
                headers,
                payload: setupInput,
            });
            assert.equal(response.statusCode, 403);
            assert.equal(response.json().code, "csrf_invalid");
        }
        assert.equal(f.writes(), 0);
        const response = await f.server.inject({
            method: "POST",
            url: "/_core/setup/provision",
            headers: f.headers,
            payload: await f.seal("provision", setupInput),
        });
        assert.equal(response.statusCode, 201);
        assert.equal(response.json().created, true);
        const retry = await f.server.inject({
            method: "POST",
            url: "/_core/setup/provision",
            headers: f.headers,
            payload: setupInput,
        });
        assert.equal(retry.statusCode, 409);
        assert.equal(f.writes(), 1);
        const closed = await f.server.inject({
            url: "/_core/setup/status",
            headers: { host: "stash.example.test" },
        });
        assert.deepEqual(closed.json(), { configured: true });
        assert.equal(closed.headers["set-cookie"], undefined);
    } finally {
        await f.server.close();
    }
});

test("setup requests bound size, credential checks, token age and cross-site status", async () => {
    const f = await fixture();
    try {
        const crossSite = await f.server.inject({
            url: "/_core/setup/status",
            headers: { "sec-fetch-site": "cross-site" },
        });
        assert.equal(crossSite.statusCode, 403);
        const huge = await f.server.inject({
            method: "POST",
            url: "/_core/setup/redbark",
            headers: f.headers,
            payload: { apiKey: "s".repeat(26_000) },
        });
        assert.equal(huge.statusCode, 413);
        assert.equal(f.writes(), 0);
        for (let attempt = 0; attempt < 9; attempt++) {
            const response = await f.server.inject({
                method: "POST",
                url: "/_core/setup/redbark",
                headers: f.headers,
                payload: await f.seal("redbark", { apiKey: "test" }),
            });
            assert.equal(response.statusCode, 200);
        }
        const limited = await f.server.inject({
            method: "POST",
            url: "/_core/setup/redbark",
            headers: f.headers,
            payload: { apiKey: "test" },
        });
        assert.equal(limited.statusCode, 429);
        assert.equal(limited.headers["retry-after"], "60");
        f.expire();
        const expired = await f.server.inject({
            method: "POST",
            url: "/_core/setup/provision",
            headers: f.headers,
            payload: setupInput,
        });
        assert.equal(expired.statusCode, 403);
    } finally {
        await f.server.close();
    }
});

test("secure setup rejects plaintext provisioning and Redbark validation", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());
    for (const [operation, payload] of [
        ["provision", setupInput],
        ["redbark", { apiKey: "fixture-key" }],
    ] as const) {
        const response = await f.server.inject({
            method: "POST",
            url: `/_core/setup/${operation}`,
            headers: f.headers,
            payload,
        });
        assert.equal(response.statusCode, 400);
    }
    assert.equal(f.writes(), 0);
});

test("first-run setup accepts only an envelope for the operation and setup token that issued it", async (t) => {
    const f = await fixture();
    t.after(() => f.server.close());

    const productKey = "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY";
    const payload = {
        ...setupInput,
        servicesMode: "stash-pro",
        stashProProductKey: productKey,
        redbarkApiKey: "rbk_setup_test".repeat(400),
    };
    const plaintext = await f.server.inject({
        method: "POST",
        url: "/_core/setup/provision",
        headers: f.headers,
        payload,
    });
    assert.equal(plaintext.statusCode, 400);
    assert.equal(f.writes(), 0);

    const encrypted = await f.seal("provision", payload);
    assert.equal(JSON.stringify(encrypted).includes(productKey), false);
    assert.equal(JSON.stringify(encrypted).includes(payload.password), false);
    assert.equal(
        JSON.stringify(encrypted).includes(payload.redbarkApiKey),
        false,
    );

    // A recipient issued for provisioning cannot admit a Redbark validation call.
    const shortProvision = await f.seal("provision", { apiKey: "fixture-key" });
    const wrongPurpose = await f.server.inject({
        method: "POST",
        url: "/_core/setup/redbark",
        headers: f.headers,
        payload: shortProvision,
    });
    assert.equal(wrongPurpose.statusCode, 409);
    assert.equal(f.writes(), 0);

    const other = await f.server.inject({ url: "/_core/setup/status" });
    const changedHeaders = {
        ...f.headers,
        cookie: String(other.headers["set-cookie"]).split(";")[0],
        "x-stash-setup-token": other.json().csrfToken,
    };
    assert.notEqual(changedHeaders.cookie, f.headers.cookie);
    const wrongOwner = await f.server.inject({
        method: "POST",
        url: "/_core/setup/provision",
        headers: changedHeaders,
        payload: encrypted,
    });
    assert.equal(wrongOwner.statusCode, 409);
    assert.equal(wrongOwner.json().code, "credential_recipient_expired");
    const correctOwner = await f.server.inject({
        method: "POST",
        url: "/_core/setup/provision",
        headers: f.headers,
        payload: encrypted,
    });
    assert.equal(correctOwner.statusCode, 201);
    assert.deepEqual(f.provisioned(), payload);
});

test("remote HTTP keeps manual setup available and requires HTTPS or loopback for Pro", async (t) => {
    const f = await fixture("http://stash.example.test");
    t.after(() => f.server.close());

    const denied = await f.issue("provision");
    assert.equal(denied.statusCode, 400);
    assert.equal(denied.json().code, "insecure_setup_transport");
    const pro = await f.server.inject({
        method: "POST",
        url: "/_core/setup/provision",
        headers: f.headers,
        payload: {
            ...setupInput,
            servicesMode: "stash-pro",
            stashProProductKey: "ABCDE-FGHIJ-KLMNO-PQRST-UVWXY",
        },
    });
    assert.equal(pro.statusCode, 400);
    assert.equal(pro.json().code, "insecure_pro_activation_transport");
    const redbark = await f.server.inject({
        method: "POST",
        url: "/_core/setup/redbark",
        headers: f.headers,
        payload: { apiKey: "fixture-key" },
    });
    assert.equal(redbark.statusCode, 200);
    const manual = await f.server.inject({
        method: "POST",
        url: "/_core/setup/provision",
        headers: f.headers,
        payload: setupInput,
    });
    assert.equal(manual.statusCode, 201);
});
