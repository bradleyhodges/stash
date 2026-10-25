import { beforeEach, expect, it, vi } from "vitest";
import { WealthAccessError } from "../wealth/security";

const mocks = vi.hoisted(() => ({
    user: vi.fn(),
    config: vi.fn(),
    day: vi.fn(),
    report: vi.fn(),
}));
vi.mock("@/lib/wealth/server", () => ({
    requireWealthUser: mocks.user,
    reportWealthFailure: mocks.report,
}));
vi.mock("@repo/database/instance-config", () => ({
    getInstanceConfig: mocks.config,
}));
vi.mock("@repo/database/calendar/holidays", () => ({ paymentDay: mocks.day }));
const { GET } = await import("../../app/api/calendar/payment-day/route");
const request = (date = "2026-12-25") =>
    new Request(
        `https://stash.test/api/calendar/payment-day?date=${encodeURIComponent(date)}`,
    );
beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue("owner");
    mocks.config.mockResolvedValue({ country: "AU", region: "WA" });
    mocks.day.mockReturnValue({ nextBusinessDay: "2026-12-29" });
});
it("authenticates before reading location or computing holidays", async () => {
    mocks.user.mockRejectedValue(new WealthAccessError("Sign in", 401));
    expect((await GET(request())).status).toBe(401);
    expect(mocks.config).not.toHaveBeenCalled();
    expect(mocks.day).not.toHaveBeenCalled();
});
it("rejects malformed and unsupported dates", async () => {
    for (const date of ["2026-02-30", "bad", "2080-01-01", "1969-12-31"])
        expect((await GET(request(date))).status).toBe(400);
    expect(mocks.day).not.toHaveBeenCalled();
});
it("uses configured geography with private caching", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.day).toHaveBeenCalledWith("2026-12-25", {
        country: "AU",
        region: "WA",
    });
});
it("reports failures without exposing configuration", async () => {
    mocks.config.mockRejectedValue(new Error("private details"));
    const response = await GET(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private details");
    expect(mocks.report).toHaveBeenCalledWith(
            "payment_day",
            expect.anything(),
        );
});
