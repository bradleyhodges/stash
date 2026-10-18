import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    readWealthState: mocks.read,
    reportWealthFailure: mocks.report,
    executeWealthCommand: vi.fn(),
}));
const { GET } = await import("../../app/api/wealth/route");

describe("wealth scope request validation", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.user.mockResolvedValue("verified-owner");
        mocks.read.mockResolvedValue({ reportingCurrency: "AUD" });
    });
    it("passes a supported scope and bounded pagination with the verified owner", async () => {
        const response = await GET(
            new NextRequest(
                "https://stash.test/api/wealth?scope=overview&page=2&limit=25",
            ),
        );
        expect(response.status).toBe(200);
        expect(mocks.read).toHaveBeenCalledWith(
            "verified-owner",
            2,
            25,
            "overview",
        );
        expect(response.headers.get("cache-control")).toContain("no-store");
    });
    it.each([
        "scope=unknown",
        "scope=",
        "scope=overview&user=other",
        "scope=goals&limit=201",
    ])("rejects invalid scope requests before reading: %s", async (query) => {
        const response = await GET(
            new NextRequest(`https://stash.test/api/wealth?${query}`),
        );
        expect(response.status).toBe(400);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it("keeps unscoped callers on the full read contract", async () => {
        expect(
            (await GET(new NextRequest("https://stash.test/api/wealth")))
                .status,
        ).toBe(200);
        expect(mocks.read).toHaveBeenCalledWith("verified-owner", 1, 100);
    });
});
