import { DomainError } from "@repo/database/query";
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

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
vi.mock("@/lib/transactions/server", () => ({
    exportTransactions: mocks.read,
}));
const { GET } = await import("../../app/api/transactions/export/route");
const request = (query: string) =>
    new NextRequest(`https://stash.example/api/transactions/export?${query}`);
beforeEach(() => {
    vi.clearAllMocks();
    mocks.owner.mockResolvedValue("owner");
    mocks.read.mockResolvedValue([]);
});
it("authenticates export and preserves every selection with private download headers", async () => {
    const response = await GET(
        request(
            "format=csv&accounts=account_01ARZ3NDEKTSV4RRFFQ69G5FA0&accounts=account_01ARZ3NDEKTSV4RRFFQ69G5FA1&categories=Utilities&categories=Groceries&user=victim",
        ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toMatch(
        /attachment; filename="transactions-.*\.csv"/,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.read).toHaveBeenCalledWith(
        "owner",
        expect.objectContaining({
            accounts: [
                "01ARZ3NDEKTSV4RRFFQ69G5FA0",
                "01ARZ3NDEKTSV4RRFFQ69G5FA1",
            ],
            categories: ["Utilities", "Groceries"],
        }),
        expect.any(AbortSignal),
    );
});
it("rejects invalid formats and filters before reading financial data", async () => {
    expect((await GET(request("format=html"))).status).toBe(400);
    expect((await GET(request("format=json&from=2026-02-30"))).status).toBe(
        400,
    );
    expect(mocks.read).not.toHaveBeenCalled();
});
it("rejects unauthenticated exports, discloses bounded errors and hides internals", async () => {
    mocks.owner.mockRejectedValueOnce(new WealthAccessError("Sign in", 401));
    expect((await GET(request("format=json"))).status).toBe(401);
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockRejectedValueOnce(
        new DomainError("Narrow the date range", 422),
    );
    expect((await GET(request("format=json"))).status).toBe(422);
    mocks.read.mockRejectedValueOnce(new Error("database secrets"));
    const failed = await GET(request("format=txt"));
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain("database secrets");
});
