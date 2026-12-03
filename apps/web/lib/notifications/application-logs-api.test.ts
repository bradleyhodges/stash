import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
    user: vi.fn(),
    admin: vi.fn(),
    config: vi.fn(),
    read: vi.fn(),
    available: vi.fn(),
    error: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({ requireWealthUser: mock.user }));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: mock.config,
}));
vi.mock("@repo/notifications/store", () => ({
    requireAdmin: mock.admin,
    NotificationError: class extends Error {
        constructor(
            message: string,
            public status = 400,
        ) {
            super(message);
        }
    },
}));
vi.mock("@repo/observability/log-reader", () => ({
    readApplicationLogs: mock.read,
    InvalidLogCursor: class extends Error {},
}));
vi.mock("@repo/observability/server", () => ({
    applicationLogger: () => ({
        fileAvailable: mock.available,
        error: mock.error,
    }),
}));

import { NotificationError } from "@repo/notifications/store";

import { GET } from "@/app/api/admin/logs/route";
import { WealthAccessError } from "@/lib/wealth/security";

const request = (query = "") =>
    new NextRequest(`https://stash.test/api/admin/logs${query}`);

describe("administrator file log access", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mock.user.mockResolvedValue("verified-user");
        mock.admin.mockResolvedValue(undefined);
        mock.config.mockResolvedValue({});
        mock.available.mockReturnValue(true);
        mock.read.mockResolvedValue({
            state: "empty",
            entries: [],
            cursor: null,
            reset: false,
            hasMore: false,
        });
    });
    it("rejects anonymous and non-administrators before filesystem access", async () => {
        mock.user.mockRejectedValueOnce(new WealthAccessError("Sign in", 401));
        expect((await GET(request())).status).toBe(401);
        expect(mock.admin).not.toHaveBeenCalled();
        mock.admin.mockRejectedValueOnce(
            new NotificationError("Administrator access required", 403),
        );
        expect((await GET(request())).status).toBe(403);
        expect(mock.read).not.toHaveBeenCalled();
        expect(mock.config).not.toHaveBeenCalled();
    });
    it("rechecks the administrator role for every cursor request", async () => {
        expect((await GET(request())).status).toBe(200);
        mock.admin.mockRejectedValueOnce(
            new NotificationError("Administrator access required", 403),
        );
        expect((await GET(request("?cursor=existing"))).status).toBe(403);
        expect(mock.admin).toHaveBeenCalledTimes(2);
        expect(mock.read).toHaveBeenCalledTimes(1);
    });
    it("forbids caller-selected files, repeated cursors and cross-site requests", async () => {
        for (const query of ["?file=../../private", "?cursor=a&cursor=b"])
            expect((await GET(request(query))).status).toBe(400);
        const crossSite = new NextRequest("https://stash.test/api/admin/logs", {
            headers: { "sec-fetch-site": "cross-site" },
        });
        expect((await GET(crossSite)).status).toBe(403);
        expect(mock.read).not.toHaveBeenCalled();
    });
    it("prevents caching and reports disk failure without internal error details", async () => {
        const response = await GET(request());
        expect(response.headers.get("cache-control")).toContain("no-store");
        mock.available.mockReturnValue(false);
        expect((await (await GET(request())).json()).state).toBe("unavailable");
        mock.read.mockRejectedValue(new Error("private/path token=secret"));
        const error = await GET(request());
        expect(error.status).toBe(503);
        expect(await error.text()).not.toContain("secret");
        expect(mock.error).toHaveBeenCalledWith(
            "logs.unavailable",
            expect.objectContaining({
                operation: "read_logs",
                error: expect.objectContaining({
                    message: "private/path token=[redacted]",
                }),
            }),
        );
    });
    it("passes installed credentials only to the reader and still loads logs if settings fail", async () => {
        mock.config.mockResolvedValueOnce({
            redbark_api_key: "configured-fixture-value",
        });
        const response = await GET(request());
        expect(response.status).toBe(200);
        expect(await response.text()).not.toContain("configured-fixture-value");
        expect(mock.read.mock.calls[0][3]).toEqual([
            "configured-fixture-value",
        ]);

        mock.config.mockRejectedValueOnce(new Error("settings unavailable"));
        expect((await GET(request())).status).toBe(200);
        expect(mock.read.mock.calls[1][3]).toEqual([]);
    });
});
