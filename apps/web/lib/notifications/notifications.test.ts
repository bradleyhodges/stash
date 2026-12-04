import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.hoisted(() => {
    process.env.STASH_ENCRYPTION_KEY = "09".repeat(32);
});

import { renderNotification } from "@repo/email/notification";
import {
    calendarParts,
    type Digest,
    priorMonth,
    wealthChange,
} from "@repo/notifications/digest";
import { emailProps } from "@repo/notifications/message";
import { billIsDue } from "@repo/notifications/recurrence";
import {
    adminCommand,
    discordUrl,
    notificationCommand,
    preferencesSchema,
    pushEndpoint,
    settingsSchema,
    subscriptionSchema,
} from "@repo/notifications/schemas";
import { seal, unseal } from "@repo/notifications/secrets";
import { deliver, responseResult } from "@repo/notifications/transport";
import { currentPushHashes, unsubscribeCurrentPush } from "./push";

const snapshot = {
    date: "2026-08-31",
    value: 100,
    incomplete: false,
    excludedCurrencies: [],
};
const digest: Digest = {
    month: "2026-09-01",
    end: "2026-09-30",
    currency: "AUD",
    spend: 125,
    previousSpend: 100,
    count: 1,
    accountCount: 1,
    excludedCurrencies: [],
    unknownAmounts: 0,
    observedAt: null,
    opening: snapshot,
    closing: { ...snapshot, date: "2026-09-30", value: 150 },
    categories: [{ name: "Groceries", amount: 125 }],
    merchants: [{ name: "Store", amount: 125 }],
    purchases: [{ name: "Store", amount: 125, date: "2026-09-09" }],
};
const app = settingsSchema.parse({
    applicationUrl: "https://stash.example.com",
    emailFrom: "stash@example.com",
});
describe("notification privacy and validation", () => {
    it("recognizes the browser's current and older saved endpoint hashes", async () => {
        const endpoint = "https://web.push.apple.com/fixture-browser";
        const unsubscribe = vi.fn(async () => true);
        vi.stubGlobal("window", {
            isSecureContext: true,
            PushManager: {},
            Notification: {},
        });
        vi.stubGlobal("navigator", {
            serviceWorker: {
                getRegistration: async () => ({
                    pushManager: {
                        getSubscription: async () => ({
                            endpoint,
                            unsubscribe,
                        }),
                    },
                }),
            },
        });
        try {
            const hashes = [
                createHash("sha512").update(endpoint).digest("hex"),
                createHash("sha256").update(endpoint).digest("hex"),
            ] as const;
            expect(await currentPushHashes()).toEqual(hashes);
            await unsubscribeCurrentPush("a".repeat(128));
            expect(unsubscribe).not.toHaveBeenCalled();
            await unsubscribeCurrentPush(hashes[1]);
            expect(unsubscribe).toHaveBeenCalledOnce();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("rejects unknown keys at every strict notification command boundary", () => {
        const subscription = {
            endpoint: "https://web.push.apple.com/a",
            keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
        };
        const cases = [
            [settingsSchema, {}],
            [preferencesSchema, {}],
            [subscriptionSchema, subscription],
            [
                notificationCommand,
                { action: "preferences", version: 0, preferences: {} },
            ],
            [
                notificationCommand,
                { action: "subscribe", label: "Browser", subscription },
            ],
            [
                notificationCommand,
                { action: "unsubscribe", id: "01ARZ3NDEKTSV4RRFFQ69G5FAV" },
            ],
            [notificationCommand, { action: "test", channel: "email" }],
            [adminCommand, { action: "settings", version: 0, settings: {} }],
            [adminCommand, { action: "role", userId: "user", role: "user" }],
            [adminCommand, { action: "generate_push_keys" }],
        ] as const;
        for (const [schema, input] of cases) {
            expect(schema.safeParse(input).success).toBe(true);
            expect(
                schema.safeParse({ ...input, unexpected: true }).success,
            ).toBe(false);
        }
        expect(
            subscriptionSchema.safeParse({
                ...subscription,
                keys: { ...subscription.keys, unexpected: true },
            }).success,
        ).toBe(false);
    });
    it("defaults every personal channel and global provider to off", () => {
        const p = preferencesSchema.parse({});
        expect([p.email, p.push, p.discord, p.sms]).toEqual([[], [], [], []]);
        expect(app.emailEnabled).toBe(false);
        expect(app.smsEnabled).toBe(false);
    });
    it("rejects role escalation, extra secret fields and unsupported events", () => {
        expect(
            notificationCommand.safeParse({ action: "role", role: "admin" })
                .success,
        ).toBe(false);
        expect(
            notificationCommand.safeParse({
                action: "preferences",
                version: 0,
                preferences: { role: "admin" },
            }).success,
        ).toBe(false);
        expect(
            adminCommand.safeParse({
                action: "settings",
                version: 0,
                settings: { secrets: {} },
            }).success,
        ).toBe(false);
        expect(
            preferencesSchema.safeParse({
                sms: ["monthly_digest"],
                phone: "+61412345678",
            }).success,
        ).toBe(false);
    });
    it("requires SMS destinations and bounded supported notification URLs", () => {
        expect(preferencesSchema.safeParse({ sms: ["bill_due"] }).success).toBe(
            false,
        );
        for (const url of [
            "http://127.0.0.1/push",
            "https://fcm.googleapis.com.evil.test/x",
            "https://user:secret@fcm.googleapis.com/x",
            "https://fcm.googleapis.com:8443/x",
        ])
            expect(pushEndpoint.safeParse(url).success).toBe(false);
        expect(
            pushEndpoint.safeParse("https://web.push.apple.com/a").success,
        ).toBe(true);
        expect(
            discordUrl.safeParse(
                "https://discord.com.evil.test/api/webhooks/x/y",
            ).success,
        ).toBe(false);
        expect(
            settingsSchema.safeParse({ applicationUrl: "javascript:alert(1)" })
                .success,
        ).toBe(false);
        expect(
            settingsSchema.safeParse({ timezone: "not/a/timezone" }).success,
        ).toBe(false);
    });
    it("binds encrypted credentials to the provider and owner and detects tampering", () => {
        const sealed = seal("private-token", "discord:alice");
        expect(sealed).not.toContain("private-token");
        expect(unseal(sealed, "discord:alice")).toBe("private-token");
        expect(() => unseal(sealed, "discord:bob")).toThrow();
        expect(() =>
            unseal(`${sealed.slice(0, -4)}AAAA`, "discord:alice"),
        ).toThrow();
    });
});
describe("digest accuracy", () => {
    it("only reports a change from complete month-end snapshots", () => {
        expect(wealthChange(digest)).toBe(50);
        expect(wealthChange({ ...digest, opening: null })).toBeNull();
        expect(
            wealthChange({
                ...digest,
                closing: { ...snapshot, date: "2026-09-29" },
            }),
        ).toBeNull();
        expect(
            wealthChange({
                ...digest,
                closing: { ...snapshot, date: digest.end, incomplete: true },
            }),
        ).toBeNull();
        expect(
            wealthChange({
                ...digest,
                opening: { ...snapshot, excludedCurrencies: ["USD"] },
            }),
        ).toBeNull();
    });
    it("handles local month boundaries and year rollovers", () => {
        expect(
            calendarParts(new Date("2026-09-30T16:00:00Z"), "Australia/Perth"),
        ).toEqual({ date: "2026-10-01", day: 1, hour: 0 });
        expect(priorMonth("2026-01-01")).toBe("2025-12-01");
    });
    it("keeps month-end and leap-day bill anchors", () => {
        expect(
            billIsDue("2026-01-31", "month", "2026-02-28", "2026-02-28"),
        ).toBe(true);
        expect(
            billIsDue("2024-02-29", "year", "2026-02-28", "2026-02-28"),
        ).toBe(true);
        expect(
            billIsDue("2026-01-30", "month", "2026-03-30", "2026-03-30"),
        ).toBe(true);
        expect(
            billIsDue("2026-10-12", "week", "2026-10-09", "2026-10-11"),
        ).toBe(false);
    });
    it("escapes merchant content and includes coverage and preference links", async () => {
        const props = emailProps(app, {
            title: "Your month",
            body: "Review",
            path: "/dashboard",
            digest: {
                ...digest,
                merchants: [{ name: "<script>alert(1)</script>", amount: 125 }],
            },
        });
        const { html, text } = await renderNotification(props);
        expect(html).not.toContain("<script>alert");
        expect(html).toContain("&lt;script&gt;");
        expect(text).toContain(
            "Transfers, pending payments and refunds are excluded",
        );
        expect(html).toContain(
            "https://stash.example.com/settings/notifications",
        );
    });
});
describe("delivery safety", () => {
    it("sends a browser payment reminder without the payment dates or amounts", async () => {
        const push = vi
            .fn()
            .mockResolvedValue({ statusCode: 201, headers: {}, body: "" });
        const details =
            "Rent of $625 is due on 2027-01-02. The next business day is 2027-01-04.";
        const result = await deliver(
            {
                id: "fixture-delivery",
                channel: "push",
                app,
                payload: {
                    title: "Payments coming up",
                    body: details,
                    path: "/budget",
                    digest,
                },
                recipient: JSON.stringify({
                    endpoint: "https://fcm.googleapis.com/fixture-browser",
                    keys: { p256dh: "A".repeat(87), auth: "A".repeat(22) },
                }),
                credential: "",
                pushPrivateKey: "fixture-key",
            },
            new AbortController().signal,
            { request: vi.fn(), push },
        );
        expect(result).toEqual({ status: "accepted" });
        expect(JSON.parse(push.mock.calls[0]?.[1])).toEqual({
            title: app.title,
            path: "/budget",
            tag: "fixture-delivery",
        });
    });

    it("opens allowed browser alert destinations inside Stash", async () => {
        const script = await readFile(
            new URL("../../public/notification-sw.js", import.meta.url),
            "utf8",
        );
        const handlers = new Map<string, (event: unknown) => void>();
        const showNotification = vi.fn();
        const openWindow = vi.fn();
        const origin = "https://stash.example.test";
        runInNewContext(script, {
            URL,
            self: {
                addEventListener: (
                    name: string,
                    handle: (event: unknown) => void,
                ) => handlers.set(name, handle),
                registration: { showNotification },
                clients: { openWindow },
                location: { origin },
            },
        });
        for (const [requested, allowed] of [
            ["/budget", "/budget"],
            ["/income?section=rental", "/income?section=rental"],
            ["/settings/application#pro", "/settings/application#pro"],
            ["https://untrusted.example.test/", "/settings/notifications"],
        ]) {
            handlers.get("push")?.({
                data: {
                    json: () => ({
                        path: requested,
                        body: "Earlier payment details",
                    }),
                },
                waitUntil: vi.fn(),
            });
            expect(showNotification.mock.lastCall?.[1].data).toEqual({
                path: allowed,
            });
            expect(showNotification.mock.lastCall?.[1].body).not.toContain(
                "Earlier payment details",
            );
            if (allowed === "/budget")
                expect(showNotification.mock.lastCall?.[1].body).toBe(
                    "You have planned payments coming up. Open Budget for details.",
                );
            handlers.get("notificationclick")?.({
                notification: { close: vi.fn(), data: { path: requested } },
                waitUntil: vi.fn(),
            });
            const destination =
                allowed === "/settings/application#pro"
                    ? "/settings/application?tab=pro"
                    : allowed;
            expect(openWindow).toHaveBeenLastCalledWith(
                `${origin}${destination}`,
            );
        }
    });

    it("retries explicit rate limiting but not ambiguous provider failures", () => {
        expect(responseResult(429, "120")).toMatchObject({
            status: "pending",
            retrySeconds: 120,
        });
        expect(responseResult(429, "120.5").retrySeconds).toBe(121);
        expect(responseResult(429, "999999").retrySeconds).toBe(86400);
        expect(responseResult(500).status).toBe("uncertain");
        expect(responseResult(403).status).toBe("failed");
        expect(responseResult(202).status).toBe("accepted");
    });
    it("defers expired work without contacting any provider", async () => {
        const request = vi.fn(),
            push = vi.fn();
        for (const channel of ["push", "email", "discord", "sms"] as const) {
            expect(
                await deliver(
                    {
                        id: "a",
                        channel,
                        app,
                        payload: {
                            title: "Review",
                            body: "Open Stash",
                            path: "/bills",
                        },
                        recipient: "",
                        credential: "",
                    },
                    AbortSignal.abort(),
                    { request, push },
                ),
            ).toEqual({
                status: "pending",
                code: "delivery_deferred",
                retrySeconds: 60,
            });
        }
        expect(request).not.toHaveBeenCalled();
        expect(push).not.toHaveBeenCalled();
    });
    it("cleans expired push subscriptions without retaining raw provider errors", async () => {
        const result = await deliver(
            {
                id: "a",
                channel: "push",
                app,
                payload: {
                    title: "Update",
                    body: "Review in Stash",
                    path: "/bills",
                },
                recipient: JSON.stringify({
                    endpoint: "https://fcm.googleapis.com/x",
                    keys: { p256dh: "A".repeat(87), auth: "A".repeat(22) },
                }),
                credential: "",
                pushPrivateKey: "private",
            },
            new AbortController().signal,
            {
                request: vi.fn(),
                push: vi.fn().mockRejectedValue({
                    statusCode: 410,
                    endpoint: "sensitive",
                }),
            },
        );
        expect(result).toEqual({
            status: "cancelled",
            code: "device_expired",
            expiredDevice: true,
        });
    });
    it("blocks mentions, redirects and financial payloads in Discord", async () => {
        const request = vi
            .fn()
            .mockResolvedValue(new Response(null, { status: 204 }));
        await deliver(
            {
                id: "a",
                channel: "discord",
                app,
                payload: {
                    title: "Review",
                    body: "Open Stash",
                    path: "/transactions",
                    digest,
                },
                recipient: `https://discord.com/api/webhooks/${"1".repeat(18)}/${"a".repeat(60)}`,
                credential: "",
            },
            new AbortController().signal,
            { request, push: vi.fn() },
        );
        const init = request.mock.calls[0][1];
        expect(init.redirect).toBe("error");
        expect(JSON.parse(init.body).allowed_mentions).toEqual({ parse: [] });
        expect(init.body).not.toContain("125");
    });
    it("encodes Twilio requests and never retries an unknown outcome", async () => {
        const request = vi
            .fn()
            .mockRejectedValue(new Error("sensitive provider body"));
        const result = await deliver(
            {
                id: "a",
                channel: "sms",
                app: {
                    ...app,
                    twilioAccountSid: `AC${"a".repeat(32)}`,
                    twilioFrom: "+61412345678",
                },
                payload: {
                    title: "Review",
                    body: "Open Stash",
                    path: "/bills",
                },
                recipient: "+61487654321",
                credential: "private",
            },
            new AbortController().signal,
            { request, push: vi.fn() },
        );
        expect(result).toEqual({
            status: "uncertain",
            code: "delivery_response_missing",
        });
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0][1].body.get("To")).toBe("+61487654321");
    });
});
