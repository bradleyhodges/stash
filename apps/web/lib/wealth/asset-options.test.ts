import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    read: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/wealth/asset-options", () => ({
    readAssetBudgetOptions: mocks.read,
}));
const { GET } = await import("../../app/api/wealth/asset-options/route");
const { WealthAccessError } = await import("./security");
describe("asset budget options", () => {
    beforeEach(() => vi.resetAllMocks());
    it("denies anonymous reads before looking up budgets", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect((await GET()).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it("uses the authenticated owner and prevents shared caching", async () => {
        mocks.user.mockResolvedValue("owner ");
        mocks.read.mockResolvedValue([
            {
                id: "01M4QMYT73B7FANB0FQAXJ26CM",
                name: "Registration",
                currency: "AUD",
            },
        ]);
        const response = await GET();
        expect(mocks.read).toHaveBeenCalledWith("owner ");
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect((await response.json()).budgets).toHaveLength(1);
    });
    it("keeps database errors out of the response", async () => {
        mocks.user.mockResolvedValue("owner");
        mocks.read.mockRejectedValue(
            new Error("sensitive database diagnostic"),
        );
        const response = await GET();
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("sensitive");
    });
});
