import assert from "node:assert/strict";
import { test } from "node:test";

import { settingsSchema } from "../schemas";

process.env.STASH_ENCRYPTION_KEY = "09".repeat(32);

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
