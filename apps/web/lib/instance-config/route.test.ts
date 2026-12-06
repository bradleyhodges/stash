import { InstanceConfigError } from "@repo/database/instance-config/resolve";
import {
    credentialRecipient,
    sealCredentials,
} from "@repo/shared/recovery-key-transport.ts";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    actor: vi.fn(),
    read: vi.fn(),
    save: vi.fn(),
    origin: vi.fn(),
    admin: vi.fn(),
    error: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@repo/database/instance-config", async () => ({
    InstanceConfigError: (
        await import("@repo/database/instance-config/resolve")
    ).InstanceConfigError,
    readInstanceConfig: mocks.read,
    saveInstanceConfig: mocks.save,
}));
vi.mock("@repo/observability/server", () => ({
    applicationLogger: () => ({ info: vi.fn(), error: mocks.error }),
}));
vi.mock("@repo/notifications/store", () => ({
    NotificationError: class extends Error {},
    requireAdmin: mocks.admin,
}));
vi.mock("@/lib/wealth/server", () => ({ requireWealthUser: mocks.actor }));
vi.mock("@/lib/wealth/security", async (original) => ({
    ...(await original<typeof import("@/lib/wealth/security")>()),
    validConfiguredWealthOrigin: mocks.origin,
}));

import { GET, POST } from "../../app/api/admin/instance-config/route";

const csrf = "a".repeat(128);
function request(body: unknown, token = csrf, cookie = csrf) {
    return new NextRequest("https://stash.test/api/admin/instance-config", {
        method: "POST",
        headers: {
            "content-type": "application/json",
            origin: "https://stash.test",
            cookie: `csrfToken=${cookie}`,
            "x-portal-csrf-token": token,
        },
        body: JSON.stringify(body),
    });
}
beforeEach(() => {
    vi.resetAllMocks();
    mocks.actor.mockResolvedValue("administrator");
    mocks.origin.mockResolvedValue(true);
    mocks.admin.mockResolvedValue(undefined);
    mocks.read.mockResolvedValue({
        version: 3,
        values: { instance_name: "Stash" },
        secrets: {},
    });
});

it("returns only the authorized repository DTO with private cache headers", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.read).toHaveBeenCalledWith("administrator");
});
it("persists a validated partial patch for the authenticated administrator", async () => {
    const patch = { version: 2, values: { instance_name: "New name" } };
    expect((await POST(request(patch))).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith("administrator", patch);
    expect(mocks.read).toHaveBeenCalledWith("administrator");
});
it("refuses an instance integration key outside the credential exchange", async () => {
    const response = await POST(
        request({
            version: 2,
            values: { redbark_api_key: "synthetic-fixture" },
        }),
    );
    expect(response.status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
});

it("opens the full versioned patch only for the authorized browser and consumes its recipient", async () => {
    const response = await POST(request({ requestCredentialRecipient: true }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const recipient = credentialRecipient.parse(await response.json());
    expect(mocks.admin).toHaveBeenCalledExactlyOnceWith("administrator");
    expect(mocks.save).not.toHaveBeenCalled();

    const patch = {
        version: 2,
        values: {
            redbark_api_key: "synthetic-fixture",
            instance_name: "New name",
        },
    };
    const sealedCredentials = await sealCredentials(
        "instance-settings",
        recipient,
        patch,
    );
    const submission = { sealedCredentials };
    const foreign = "b".repeat(128);
    expect((await POST(request(submission, foreign, foreign))).status).toBe(
        400,
    );
    expect(mocks.save).not.toHaveBeenCalled();
    expect((await POST(request(submission))).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith("administrator", patch);
    expect((await POST(request(submission))).status).toBe(400);
    expect(mocks.save).toHaveBeenCalledOnce();
});

it("keeps credential removal available without a recipient", async () => {
    const patch = { version: 2, values: { notify_email_resend_api_key: "" } };
    expect((await POST(request(patch))).status).toBe(200);
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith("administrator", patch);
});
it("rejects foreign origins and missing CSRF tokens before writes", async () => {
    expect((await POST(request({ version: 2, values: {} }, ""))).status).toBe(
        403,
    );
    mocks.origin.mockResolvedValue(false);
    expect((await POST(request({ version: 2, values: {} }))).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
});
it.each([
    { version: 2, values: { singleton: false } },
    { version: 2, values: { is_digest_enabled: "false" } },
    { version: 2, values: { redbark_api_key: "x".repeat(20_000) } },
])("rejects malformed or oversized edits", async (body) => {
    expect([400, 413]).toContain((await POST(request(body))).status);
    expect(mocks.save).not.toHaveBeenCalled();
});
it.each([400, 403, 409, 429])(
    "preserves actionable configuration error %i",
    async (status) => {
        mocks.save.mockRejectedValue(
            new InstanceConfigError("Review these settings", status),
        );
        const response = await POST(
            request({ version: 2, values: { instance_name: "New" } }),
        );
        expect(response.status).toBe(status);
        expect(await response.json()).toEqual({
            error: "Review these settings",
        });
    },
);
it("does not expose unknown database errors", async () => {
    mocks.read.mockRejectedValue(
        new Error("Settings lookup failed", {
            cause: Object.assign(
                new Error(
                    "connection postgres://admin:database-secret@localhost/stash refused",
                ),
                {
                    code: "ECONNREFUSED",
                },
            ),
        }),
    );
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("Settings lookup failed");
    expect(mocks.error).toHaveBeenCalledWith(
        "settings.failed",
        expect.objectContaining({
            operation: "instance_config_read",
            error: expect.objectContaining({
                message: "Settings lookup failed",
                cause: expect.objectContaining({ code: "ECONNREFUSED" }),
            }),
        }),
    );
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain(
        "database-secret",
    );
});
