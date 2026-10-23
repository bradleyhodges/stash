vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: async () => ({ instance_url: "" }),
}));

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    write: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    readWealthState: mocks.read,
    executeWealthCommand: mocks.write,
    reportWealthFailure: mocks.report,
}));
const { GET, POST } = await import("../../app/api/wealth/route");
const { WealthAccessError } = await import("./security");
const token = "a".repeat(128);
const body = {
    action: "snapshot.create",
    requestId: "66b60f01-2c29-481b-826f-92b91f701b30",
    date: "2026-10-09",
};
function post(
    extraHeaders: Record<string, string> = {},
    payload: unknown = body,
) {
    return new NextRequest("https://stash.test/api/wealth", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Cookie: `csrfToken=${token}`,
            "x-portal-csrf-token": token,
            Origin: "https://stash.test",
            ...extraHeaders,
        },
        body: JSON.stringify(payload),
    });
}

describe("wealth API", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.user.mockResolvedValue("verified-owner");
    });
    it("rejects unauthenticated reads and writes before data access", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect(
            (await GET(new NextRequest("https://stash.test/api/wealth")))
                .status,
        ).toBe(401);
        expect((await POST(post())).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("passes bounded pagination and the verified owner to the repository", async () => {
        mocks.read.mockResolvedValue({ reportingCurrency: "AUD" });
        const response = await GET(
            new NextRequest("https://stash.test/api/wealth?page=2&limit=25"),
        );
        expect(mocks.read).toHaveBeenCalledWith("verified-owner", 2, 25);
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(
            (
                await GET(
                    new NextRequest("https://stash.test/api/wealth?limit=201"),
                )
            ).status,
        ).toBe(400);
    });
    it("rejects forged tokens and foreign origins without mutations", async () => {
        expect(
            (await POST(post({ "x-portal-csrf-token": "b".repeat(128) })))
                .status,
        ).toBe(403);
        expect(
            (await POST(post({ Origin: "https://foreign.test" }))).status,
        ).toBe(403);
        expect(mocks.write).not.toHaveBeenCalled();
    });
    it("accepts strict commands and preserves their retry key", async () => {
        mocks.write.mockResolvedValue({ success: true, id: "created-record" });
        const response = await POST(post());
        expect(response.status).toBe(200);
        expect(mocks.write).toHaveBeenCalledWith("verified-owner", body);
        expect(await response.json()).toEqual({
            success: true,
            id: "created-record",
        });
        expect(
            (await POST(post({}, { ...body, userId: "foreign-owner" }))).status,
        ).toBe(400);
    });
    it.each([
        "01M4QMYT73B7FANB0FQAXJ26CM",
        "property_01M4QMYT73B7FANB0FQAXJ26CM",
        "account_acct_remote",
    ])(
        "rejects invalid account identifiers before mutation: %s",
        async (id) => {
            const response = await POST(
                post(
                    {},
                    {
                        action: "account.nickname",
                        requestId: body.requestId,
                        id,
                        nickname: "Credit Card",
                    },
                ),
            );
            expect(response.status).toBe(400);
            expect(mocks.write).not.toHaveBeenCalled();
        },
    );
});
