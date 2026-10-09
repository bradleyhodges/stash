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
vi.mock("@repo/database/budget/read", () => ({ readBudgetPlan: mocks.read }));
const { GET } = await import("../../app/api/budget/plan/route");
const { WealthAccessError } = await import("./security");
const request = (query = "asOf=2026-10-09") =>
    new Request(`https://stash.test/api/budget/plan?${query}`);
describe("budget plan API", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.user.mockResolvedValue("owner");
    });
    it("authenticates before reading", async () => {
        mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
        expect((await GET(request())).status).toBe(401);
        expect(mocks.read).not.toHaveBeenCalled();
    });
    it.each(["", "asOf=invalid", "asOf=2026-02-31"])(
        "rejects invalid date %s",
        async (query) => {
            expect((await GET(request(query))).status).toBe(400);
            expect(mocks.read).not.toHaveBeenCalled();
        },
    );
    it("uses session ownership, passes cancellation and prevents shared caching", async () => {
        mocks.read.mockResolvedValue({ entries: [] });
        const req = request("asOf=2026-10-09&user=someone-else");
        const response = await GET(req);
        expect(mocks.read).toHaveBeenCalledWith(
            "owner",
            "2026-10-09",
            undefined,
            req.signal,
        );
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("vary")).toBe("Cookie");
    });
    it("does not expose database diagnostics", async () => {
        mocks.read.mockRejectedValue(new Error("sensitive detail"));
        const response = await GET(request());
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain("sensitive");
        expect(mocks.report).toHaveBeenCalledWith("budget_plan");
    });
});
