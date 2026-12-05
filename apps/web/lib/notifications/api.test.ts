import { InstanceConfigError } from "@repo/database/instance-config/resolve";
import {
    credentialRecipient,
    sealCredentials,
} from "@repo/shared/recovery-key-transport.ts";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));
vi.mock("@repo/observability/server", () => ({
    applicationLogger: () => ({ info: vi.fn() }),
}));

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    write: vi.fn(),
    adminRead: vi.fn(),
    requireAdmin: vi.fn(),
    adminWrite: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/notifications/store", () => ({
    NotificationError: class extends Error {
        constructor(
            message: string,
            public status = 400,
        ) {
            super(message);
        }
    },
    readUserSettings: mocks.read,
    updateUserSettings: mocks.write,
    readAdminSettings: mocks.adminRead,
    requireAdmin: mocks.requireAdmin,
    updateAdminSettings: mocks.adminWrite,
}));
const { notificationRoute } = await import("./api");
const { NotificationError } = await import("@repo/notifications/store");
const { WealthAccessError } = await import("@/lib/wealth/security");
const personal = notificationRoute(false),
    admin = notificationRoute(true);
const token = "a".repeat(128);
const body = { action: "preferences", version: 0, preferences: {} };
const fixtureWebhook = `https://discord.com/api/webhooks/${"0".repeat(17)}/${"a".repeat(40)}`;
const request = (
    payload: unknown = body,
    headers: Record<string, string> = {},
) =>
    new NextRequest("https://stash.test/api/notifications", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: `csrfToken=${token}`,
            "x-portal-csrf-token": token,
            Origin: "https://stash.test",
            ...headers,
        },
        body: JSON.stringify(payload),
    });
describe("notification API boundaries", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.user.mockResolvedValue("verified-user");
        mocks.requireAdmin.mockResolvedValue(undefined);
    });
    it("refuses a new personal webhook outside the credential exchange", async () => {
        const response = await personal.POST(
            request({
                ...body,
                discordWebhook: fixtureWebhook,
            }),
        );
        expect(response.status).toBe(400);
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("keeps browser push credentials sealed and binds the exchange to the notification route", async () => {
        const input = {
            action: "subscribe",
            label: "Fixture browser",
            subscription: {
                endpoint: "https://fcm.googleapis.com/fcm/send/fixture",
                keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
            },
        };
        expect((await personal.POST(request(input))).status).toBe(400);
        const issued = await personal.POST(
            request({ requestCredentialRecipient: true }),
        );
        expect(issued.status).toBe(200);
        const recipient = credentialRecipient.parse(await issued.json());
        const sealedCredentials = await sealCredentials(
            "notification-settings",
            recipient,
            input,
        );
        expect((await admin.POST(request({ sealedCredentials }))).status).toBe(
            400,
        );
        expect(mocks.adminWrite).not.toHaveBeenCalled();
        expect(
            (await personal.POST(request({ sealedCredentials }))).status,
        ).toBe(200);
        expect(mocks.write).toHaveBeenCalledExactlyOnceWith(
            "verified-user",
            input,
        );
    });
    it("checks the live administrator role before issuing a notification recipient", async () => {
        mocks.requireAdmin.mockRejectedValue(
            new NotificationError("Administrator access required", 403),
        );
        const response = await admin.POST(
            request({ requestCredentialRecipient: true }),
        );
        expect(response.status).toBe(403);
        expect(await response.json()).not.toHaveProperty("publicKey");
        expect(mocks.adminWrite).not.toHaveBeenCalled();
    });
    it("requires authentication before any settings access", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect(
            (
                await personal.GET(
                    new NextRequest("https://stash.test/api/notifications"),
                )
            ).status,
        ).toBe(401);
        expect((await admin.POST(request())).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
        expect(mocks.adminWrite).not.toHaveBeenCalled();
    });
    it("rejects forged CSRF tokens, foreign origins and injected owners", async () => {
        expect(
            (
                await personal.POST(
                    request(body, { "x-portal-csrf-token": "b".repeat(128) }),
                )
            ).status,
        ).toBe(403);
        expect(
            (
                await personal.POST(
                    request(body, { Origin: "https://evil.test" }),
                )
            ).status,
        ).toBe(403);
        expect(
            (await personal.POST(request({ ...body, userId: "another-user" })))
                .status,
        ).toBe(400);
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("uses only the verified subject and disables response caching", async () => {
        const response = await personal.POST(request());
        expect(response.status).toBe(200);
        expect(mocks.write.mock.calls[0][0]).toBe("verified-user");
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(mocks.write.mock.calls[0][1].preferences.email).toEqual([]);
    });
    it("returns public device and delivery identifiers", async () => {
        const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
        mocks.read.mockResolvedValue({
            devices: [{ id, label: "Browser" }],
            history: [{ id, status: "delivered" }],
        });
        const response = await personal.GET(
            new NextRequest("https://stash.test/api/notifications"),
        );
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({
            devices: [{ id: `device_${id}` }],
            history: [{ id: `notification_${id}` }],
        });
    });
    it("returns public admin history and audit IDs, keeps auth user IDs and omits the worker ID", async () => {
        const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
        mocks.adminRead.mockResolvedValue({
            users: [{ id: "auth-user" }],
            history: [{ id }],
            audit: [{ id }],
            job: {
                id: true,
                failures: 0,
                last_finished_at: null,
                last_started_at: null,
                processed: 0,
                status: "never_run",
            },
        });
        const response = await admin.GET(
            new NextRequest("https://stash.test/api/admin/settings"),
        );
        expect(response.status).toBe(200);
        const data = await response.json();
        expect(data).toMatchObject({
            users: [{ id: "auth-user" }],
            history: [{ id: `notification_${id}` }],
            audit: [{ id: `audit_${id}` }],
        });
        expect(data.job).not.toHaveProperty("id");
    });
    it("decodes device IDs only after strict public validation", async () => {
        const id = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
        for (const invalid of [
            id,
            `notification_${id}`,
            "11111111-1111-4111-8111-111111111111",
        ]) {
            expect(
                (
                    await personal.POST(
                        request({ action: "unsubscribe", id: invalid }),
                    )
                ).status,
            ).toBe(400);
        }
        expect(mocks.write).not.toHaveBeenCalled();
        expect(
            (
                await personal.POST(
                    request({ action: "unsubscribe", id: `device_${id}` }),
                )
            ).status,
        ).toBe(200);
        expect(mocks.write).toHaveBeenCalledWith("verified-user", {
            action: "unsubscribe",
            id,
        });
    });
    it("surfaces server-side admin denial without reading credentials", async () => {
        mocks.adminRead.mockRejectedValue(
            new NotificationError("Administrator access required", 403),
        );
        mocks.adminWrite.mockRejectedValue(
            new NotificationError("Administrator access required", 403),
        );
        expect(
            (
                await admin.GET(
                    new NextRequest("https://stash.test/api/admin/settings"),
                )
            ).status,
        ).toBe(403);
        expect(
            (
                await admin.POST(
                    request({
                        action: "role",
                        userId: "verified-user",
                        role: "admin",
                    }),
                )
            ).status,
        ).toBe(403);
        expect(
            (
                await personal.POST(
                    request({
                        action: "role",
                        userId: "verified-user",
                        role: "admin",
                    }),
                )
            ).status,
        ).toBe(400);
    });
    it("bounds pagination and sanitizes unexpected failures", async () => {
        expect(
            (
                await admin.GET(
                    new NextRequest(
                        "https://stash.test/api/admin/settings?page=0",
                    ),
                )
            ).status,
        ).toBe(400);
        mocks.read.mockRejectedValue(new Error("private-provider-secret"));
        const response = await personal.GET(
            new NextRequest("https://stash.test/api/notifications"),
        );
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("private-provider-secret");
        expect(mocks.report).toHaveBeenCalledWith(
            "notifications",
            expect.anything(),
        );
    });
    it.each([
        [400, "Add a push contact address"],
        [403, "Administrator access required"],
        [409, "Settings changed. Reload and try again"],
        [429, "Too many changes. Try again shortly"],
    ])("preserves configuration failure status %i", async (status, message) => {
        mocks.adminWrite.mockRejectedValue(
            new InstanceConfigError(message, status),
        );
        const response = await admin.POST(
            request({ action: "generate_push_keys" }),
        );
        expect(response.status).toBe(status);
        expect(await response.json()).toEqual({ error: message });
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(mocks.report).not.toHaveBeenCalled();
    });
    it.each([personal, admin])(
        "sanitizes configuration availability failures",
        async (route) => {
            const failure = new InstanceConfigError(
                "Saved private provider configuration could not be decrypted",
                503,
            );
            mocks.read.mockRejectedValue(failure);
            mocks.adminRead.mockRejectedValue(failure);
            const response = await route.GET(
                new NextRequest("https://stash.test/api/notifications"),
            );
            expect(response.status).toBe(503);
            expect(await response.json()).toEqual({
                error: "Notification settings are temporarily unavailable",
            });
            expect(response.headers.get("cache-control")).toContain("no-store");
            expect(mocks.report).toHaveBeenCalledWith(
                "notifications",
                expect.anything(),
            );
        },
    );
});
