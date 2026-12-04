import assert from "node:assert/strict";
import { test } from "node:test";
import type { LogDetails } from "@repo/observability/log-record";

import { settingsSchema } from "../schemas";
import type { DeliveryInput } from "../transport";

process.env.STASH_ENCRYPTION_KEY = "09".repeat(32);

test("provider retry delays accept seconds and HTTP dates within the queue bounds", async (t) => {
    const { responseResult } = await import("../transport");
    const now = Date.parse("2026-12-01T04:30:00.000Z");
    t.mock.method(Date, "now", () => now);
    for (const [header, seconds] of [
        ["150", 150],
        [new Date(now + 150_000).toUTCString(), 150],
        [new Date(now - 150_000).toUTCString(), 60],
        [new Date(now + 172_800_000).toUTCString(), 86_400],
        ["invalid", 60],
    ] as const)
        assert.equal(responseResult(429, header).retrySeconds, seconds);
});

test("Discord targets the configured thread and permits only the explicitly enabled role", async () => {
    const { deliver } = await import("../transport");
    for (const mentions of [false, true]) {
        const requests: { url: string; init: RequestInit }[] = [];
        const result = await deliver(
            {
                id: "notification",
                channel: "discord",
                app: settingsSchema.parse({
                    applicationUrl: "https://stash.example.com",
                    discordUsername: "Household",
                    discordAvatarUrl: "https://example.com/avatar.png",
                    discordRoleId: "123456789012345678",
                    discordThreadId: "223456789012345678",
                    discordUseMentions: mentions,
                }),
                payload: {
                    title: "Review",
                    body: "@everyone Open Stash",
                    path: "/budget",
                },
                recipient: `https://discord.com/api/webhooks/${"1".repeat(18)}/${"a".repeat(60)}`,
                credential: "",
            },
            new AbortController().signal,
            {
                request: async (url, init) => {
                    assert.ok(init);
                    requests.push({ url: String(url), init });

                    return new Response(null, { status: 204 });
                },
                push: async () => {
                    throw new Error("Push should not run");
                },
            },
        );
        assert.equal(result.status, "accepted");
        assert.equal(requests.length, 1);
        const request = requests[0];
        assert.ok(request);
        const url = new URL(request.url);
        assert.equal(url.searchParams.get("thread_id"), "223456789012345678");
        assert.equal(url.searchParams.get("wait"), "true");
        assert.equal(request.init.redirect, "error");
        const body = JSON.parse(String(request.init.body));
        assert.equal(body.username, "Household");
        assert.equal(body.avatar_url, "https://example.com/avatar.png");
        assert.deepEqual(
            body.allowed_mentions,
            mentions
                ? { parse: [], roles: ["123456789012345678"] }
                : { parse: [] },
        );
        assert.equal(body.content.includes("<@&123456789012345678>"), mentions);
    }
});

/** A private delivery fixture whose content must never appear in diagnostics. */
const deliveryInput = (): DeliveryInput => ({
    id: "delivery-123",
    attempt: 2,
    channel: "sms",
    app: settingsSchema.parse({
        applicationUrl: "https://stash.example.com",
        twilioAccountSid: `AC${"1".repeat(32)}`,
        twilioFrom: "+61400111222",
    }),
    payload: {
        title: "Private title",
        body: "Sensitive financial message",
        path: "/budget",
    },
    recipient: "+61400999888",
    credential: "provider-secret",
});

test("unexpected transport failures retain local causes without private content or unsafe retries", async () => {
    const { deliver } = await import("../transport");
    const failures: LogDetails[] = [];
    const input = deliveryInput();
    const cause = Object.assign(
        new Error(
            `Connection reset for ${input.recipient} ${input.credential} ${input.payload.body}`,
        ),
        { code: "ECONNRESET" },
    );
    const result = await deliver(input, new AbortController().signal, {
        request: async () => {
            throw new TypeError("fetch failed", { cause });
        },
        push: async () => {
            throw new Error("unexpected push");
        },
        reportFailure: (details) => {
            failures.push(details);
        },
    });
    assert.deepEqual(result, {
        status: "uncertain",
        code: "delivery_response_missing",
    });
    assert.equal(failures.length, 1);
    assert.equal(failures[0]?.error?.message, "fetch failed");
    assert.equal(
        (failures[0]?.error?.cause as { code: string } | undefined)?.code,
        "ECONNRESET",
    );
    assert.equal(failures[0]?.context?.deliveryId, input.id);
    assert.equal(failures[0]?.context?.attempt, 2);
    assert.equal(failures[0]?.context?.retryScheduled, false);
    assert.doesNotMatch(
        JSON.stringify(failures),
        /61400999888|provider-secret|Sensitive financial message/,
    );
});

test("provider rejection records status and retry policy without reading response bodies", async () => {
    const { deliver } = await import("../transport");
    const failures: LogDetails[] = [];
    const result = await deliver(
        deliveryInput(),
        new AbortController().signal,
        {
            request: async () =>
                new Response("private-provider-body", {
                    status: 429,
                    headers: { "retry-after": "120" },
                }),
            push: async () => {
                throw new Error("unexpected push");
            },
            reportFailure: (details) => {
                failures.push(details);
            },
        },
    );
    assert.deepEqual(result, {
        status: "pending",
        code: "provider_rate_limited",
        retrySeconds: 120,
    });
    assert.equal(failures[0]?.context?.providerStatus, 429);
    assert.equal(failures[0]?.context?.retryScheduled, true);
    assert.doesNotMatch(JSON.stringify(failures), /private-provider-body/);
});

test("TLS failures surface a secure connection error without retrying an uncertain delivery", async () => {
    const { deliver } = await import("../transport");
    const failures: LogDetails[] = [];
    const input = deliveryInput();
    const cause = Object.assign(
        new Error(`Invalid peer for ${input.credential}`),
        {
            code: "ERR_TLS_CERT_ALTNAME_INVALID",
        },
    );
    const result = await deliver(input, new AbortController().signal, {
        request: async () => {
            throw new TypeError("fetch failed", { cause });
        },
        push: async () => {
            throw new Error("unexpected push");
        },
        reportFailure: (details) => {
            failures.push(details);
        },
    });

    assert.deepEqual(result, {
        status: "uncertain",
        code: "provider_tls_failed",
    });
    assert.equal(failures[0]?.context?.retryScheduled, false);
    assert.doesNotMatch(JSON.stringify(failures), /provider-secret/);
});

test("push provider errors omit embedded response bodies and retain the conservative outcome", async () => {
    const { deliver } = await import("../transport");
    const failures: LogDetails[] = [];
    const input = deliveryInput();
    const result = await deliver(
        {
            ...input,
            channel: "push",
            recipient: JSON.stringify({
                endpoint:
                    "https://fcm.googleapis.com/fcm/send/private-endpoint",
                keys: { p256dh: "a".repeat(87), auth: "a".repeat(22) },
            }),
        },
        new AbortController().signal,
        {
            request: async () => {
                throw new Error("unexpected fetch");
            },
            push: async () => {
                throw Object.assign(new Error("private-provider-body"), {
                    statusCode: 503,
                    body: "private-provider-body",
                });
            },
            reportFailure: (details) => {
                failures.push(details);
            },
        },
    );
    assert.deepEqual(result, {
        status: "uncertain",
        code: "provider_response_uncertain",
    });
    assert.equal(failures[0]?.context?.providerStatus, 503);
    assert.doesNotMatch(
        JSON.stringify(failures),
        /private-provider-body|private-endpoint/,
    );
});
