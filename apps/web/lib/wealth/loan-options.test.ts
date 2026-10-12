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
    readAssetLoanOptions: mocks.read,
}));
const { GET } = await import("../../app/api/wealth/loan-options/route");
const { WealthAccessError } = await import("./security");
describe("property loan choices", () => {
    beforeEach(() => vi.resetAllMocks());
    it("requires authentication before querying loans", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect((await GET()).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it("scopes choices to the authenticated owner and disables shared caching", async () => {
        mocks.user.mockResolvedValue("owner");
        const loans = [
            {
                id: "01M4QMYT73B7FANB0FQAXJ26CM",
                bankLogo: "https://bank.example/logo.png",
                linkedAccountId: null,
            },
            {
                id: "01M4QMYT73B7FANB0FQAXJ26CN",
                bankLogo: null,
                linkedAccountId: null,
            },
        ];
        mocks.read.mockResolvedValue(loans);
        const response = await GET();
        expect(mocks.read).toHaveBeenCalledWith("owner");
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect((await response.json()).loans).toEqual(
            loans.map((loan) => ({ ...loan, id: `liability_${loan.id}` })),
        );
    });
    it("returns a safe failure without database details", async () => {
        mocks.user.mockResolvedValue("owner");
        mocks.read.mockRejectedValue(new Error("private SQL"));
        const response = await GET();
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("private SQL");
    });
});
