import { beforeEach, expect, it, vi } from "vitest";
import { WealthAccessError } from "../wealth/security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    admin: vi.fn(),
    report: vi.fn(),
    storage: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/env", () => ({
    env: {
        get STASH_STORAGE_DIR() {
            return mocks.storage();
        },
        STASH_LOGS_DIR: "/runtime/logs",
        STASH_ENCRYPTION_KEY: "must-not-leak",
        STASH_REDBARK_API_KEY: "must-not-leak-either",
    },
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/notifications/store", () => ({
    requireAdmin: mocks.admin,
    NotificationError: class extends Error {
        constructor(
            message: string,
            public status = 400,
        ) {
            super(message);
        }
    },
}));
const { GET } = await import(
    "../../app/api/admin/instance-config/environment/route"
);
const { NotificationError } = await import("@repo/notifications/store");
beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("owner");
    mocks.admin.mockResolvedValue(undefined);
    mocks.storage.mockReturnValue("/runtime/storage");
});
it("returns only the explicitly allowed directories after administrator authorization", async () => {
    const response = await GET();
    expect(mocks.admin).toHaveBeenCalledWith("owner");
    expect(await response.json()).toEqual({
        storageDirectory: "/runtime/storage",
        logsDirectory: "/runtime/logs",
    });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toBe("Cookie");
    mocks.storage.mockReturnValue("/changed/storage");
    expect(await (await GET()).json()).toEqual({
        storageDirectory: "/changed/storage",
        logsDirectory: "/runtime/logs",
    });
});
it("does not read environment values for anonymous or non-administrator requests", async () => {
    mocks.user.mockRejectedValueOnce(new WealthAccessError("Sign in", 401));
    expect((await GET()).status).toBe(401);
    expect(mocks.admin).not.toHaveBeenCalled();
    mocks.admin.mockRejectedValueOnce(
        new NotificationError("Administrator required", 403),
    );
    expect((await GET()).status).toBe(403);
    expect(mocks.storage).not.toHaveBeenCalled();
});
it("does not expose internal errors", async () => {
    mocks.storage.mockImplementation(() => {
        throw new Error("private details");
    });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private details");
    expect(mocks.report).toHaveBeenCalledWith("instance_environment");
});
