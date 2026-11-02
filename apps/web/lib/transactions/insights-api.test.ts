import { DomainError } from "@repo/database/query";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WealthAccessError } from "../wealth/security";

const mocks = vi.hoisted(() => ({
    owner: vi.fn(),
    read: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.owner,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/transactions/insights", () => ({
    readCashFlow: mocks.read,
}));
const { GET } = await import("../../app/api/transactions/insights/route");
const request = (extra = "") =>
    new NextRequest(
        `https://stash.example/api/transactions/insights?from=2026-10-01&to=2026-10-09${extra}`,
    );
describe("cash-flow HTTP boundary", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.owner.mockResolvedValue("verified-owner");
        mocks.read.mockResolvedValue({ count: 0, sources: [], categories: [] });
    });
    it("uses session ownership and private no-store responses", async () => {
        const response = await GET(
            request(
                "&account=account_01ARZ3NDEKTSV4RRFFQ69G5FAV&search=salary",
            ),
        );
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(mocks.read).toHaveBeenCalledWith(
            "verified-owner",
            {
                from: "2026-10-01",
                to: "2026-10-09",
                account: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
                search: "salary",
            },
            expect.any(AbortSignal),
        );
    });
    it("rejects unauthenticated reads before database access", async () => {
        mocks.owner.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect((await GET(request())).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it("rejects ownership injection and invalid ranges", async () => {
        expect((await GET(request("&user=victim"))).status).toBe(400);
        expect((await GET(request("&to=2028-10-09"))).status).toBe(400);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it("returns safe bounds errors and hides internal details", async () => {
        mocks.read.mockRejectedValueOnce(
            new DomainError("Narrow the date range", 422),
        );
        expect((await GET(request())).status).toBe(422);
        mocks.read.mockRejectedValueOnce(
            new Error("private database internals"),
        );
        const response = await GET(request());
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain(
            "private database internals",
        );
        expect(mocks.report).toHaveBeenCalledWith(
            "cash_flow_request",
            expect.anything(),
        );
    });
});
